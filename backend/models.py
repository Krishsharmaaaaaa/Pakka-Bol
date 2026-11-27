"""Server-side validation models and structured API errors for Pakka Bol."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_TRANSCRIPT_LEN = 1000
MAX_CUSTOMER_LEN = 120
MAX_ITEM_LEN = 120
MAX_UNIT_LEN = 40
MAX_CHALLAN_LEN = 60
MAX_NOTE_LEN = 500
MAX_QUANTITY = 1_000_000
MAX_AMOUNT_RUPEES = 100_000_000  # 10 crore INR upper sanity limit


class APIError(Exception):
    """Structured domain validation/conflict/not-found error."""

    def __init__(
        self,
        message: str,
        status_code: int = 422,
        field: str | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.field = field


def _clean_text(value: str, field_name: str, max_len: int, required: bool = True) -> str:
    cleaned = " ".join(value.strip().split())
    if required and not cleaned:
        raise APIError(f"{field_name} is required.", status_code=422, field=field_name)
    if len(cleaned) > max_len:
        raise APIError(
            f"{field_name} must be {max_len} characters or fewer.",
            status_code=422,
            field=field_name,
        )
    return cleaned


class ParseRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(..., min_length=0, max_length=MAX_TRANSCRIPT_LEN)


class InterpretReplyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(..., min_length=0, max_length=MAX_TRANSCRIPT_LEN)
    fields: dict = Field(default_factory=dict)
    context: Literal["supplier_confirm", "receiver_confirm", "receiver_discrepancy"]


class DeliveryFieldsInput(BaseModel):
    model_config = ConfigDict(extra="ignore")
    customer: str
    item: Optional[str] = None
    quantity: int
    unit: str
    amount: float
    challan_number: str

    @field_validator("customer")
    @classmethod
    def validate_customer(cls, v: str) -> str:
        return _clean_text(v, "customer", MAX_CUSTOMER_LEN)

    @field_validator("unit")
    @classmethod
    def validate_unit(cls, v: str) -> str:
        return _clean_text(v, "unit", MAX_UNIT_LEN)

    @field_validator("item")
    @classmethod
    def validate_item(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            return None
        if len(cleaned) > MAX_ITEM_LEN:
            raise APIError(
                f"item must be {MAX_ITEM_LEN} characters or fewer.",
                status_code=422,
                field="item",
            )
        return cleaned

    @field_validator("quantity", mode="before")
    @classmethod
    def validate_quantity(cls, v: object) -> int:
        if isinstance(v, bool):
            raise APIError("quantity must be a whole number.", status_code=422, field="quantity")
        if isinstance(v, float) and not v.is_integer():
            raise APIError(
                "quantity must be a whole number (decimals not supported in MVP).",
                status_code=422,
                field="quantity",
            )
        try:
            qty = int(v)  # type: ignore[arg-type]
        except (TypeError, ValueError) as exc:
            raise APIError("quantity must be a whole number.", status_code=422, field="quantity") from exc
        if qty <= 0 or qty > MAX_QUANTITY:
            raise APIError(
                f"quantity must be between 1 and {MAX_QUANTITY}.",
                status_code=422,
                field="quantity",
            )
        return qty

    @field_validator("amount", mode="before")
    @classmethod
    def validate_amount(cls, v: object) -> float:
        if isinstance(v, bool):
            raise APIError("amount must be a positive number.", status_code=422, field="amount")
        try:
            amt = float(v)  # type: ignore[arg-type]
        except (TypeError, ValueError) as exc:
            raise APIError("amount must be a positive number.", status_code=422, field="amount") from exc
        if amt <= 0 or amt > MAX_AMOUNT_RUPEES:
            raise APIError(
                f"amount must be greater than 0 and at most {MAX_AMOUNT_RUPEES}.",
                status_code=422,
                field="amount",
            )
        return amt

    @field_validator("challan_number")
    @classmethod
    def validate_challan(cls, v: str) -> str:
        return _clean_text(v, "challan_number", MAX_CHALLAN_LEN)


class CreateDeliveryRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    fields: DeliveryFieldsInput
    original_transcript: str
    input_mode: Literal["voice", "typed", "sample"]

    @field_validator("original_transcript")
    @classmethod
    def validate_transcript(cls, v: str) -> str:
        return _clean_text(v, "original_transcript", MAX_TRANSCRIPT_LEN)


class ReceiverRespondRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    outcome: Literal["confirmed", "discrepancy"]
    received_quantity: int
    note: Optional[str] = None
    transcript: Optional[str] = None
    input_mode: Literal["voice", "typed", "buttons"]

    @field_validator("received_quantity", mode="before")
    @classmethod
    def validate_received_quantity(cls, v: object) -> int:
        if isinstance(v, bool):
            raise APIError(
                "received_quantity must be a whole number.",
                status_code=422,
                field="received_quantity",
            )
        if isinstance(v, float) and not v.is_integer():
            raise APIError(
                "received_quantity must be a whole number.",
                status_code=422,
                field="received_quantity",
            )
        try:
            qty = int(v)  # type: ignore[arg-type]
        except (TypeError, ValueError) as exc:
            raise APIError(
                "received_quantity must be a whole number.",
                status_code=422,
                field="received_quantity",
            ) from exc
        if qty < 0 or qty > MAX_QUANTITY:
            raise APIError(
                f"received_quantity must be between 0 and {MAX_QUANTITY}.",
                status_code=422,
                field="received_quantity",
            )
        return qty

    @field_validator("note")
    @classmethod
    def validate_note(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            return None
        if len(cleaned) > MAX_NOTE_LEN:
            raise APIError(
                f"note must be {MAX_NOTE_LEN} characters or fewer.",
                status_code=422,
                field="note",
            )
        return cleaned

    @field_validator("transcript")
    @classmethod
    def validate_transcript(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            return None
        if len(cleaned) > MAX_TRANSCRIPT_LEN:
            raise APIError(
                f"transcript must be {MAX_TRANSCRIPT_LEN} characters or fewer.",
                status_code=422,
                field="transcript",
            )
        return cleaned
