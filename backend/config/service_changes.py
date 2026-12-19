"""Explicit operations on one service; renewal never buys or resets traffic."""

from datetime import datetime
from decimal import Decimal
from typing import Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ServiceChange(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    action: Literal["pause", "resume", "renew", "reset_usage", "reconcile_usage"]
    expected_cycle_ends_at: datetime | None = None
    days: int | None = Field(default=None, gt=0, le=36500, strict=True)
    price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")

    verified_total_bytes: int | None = Field(default=None, ge=0, le=2**53 - 1, strict=True)
    expected_raw_bytes: int | None = Field(default=None, ge=0, le=2**53 - 1, strict=True)
    evidence: str | None = Field(default=None, min_length=1, max_length=1000)

    @model_validator(mode="after")
    def validate_renewal(self) -> Self:
        if self.action == "reset_usage":
            if "expected_cycle_ends_at" not in self.model_fields_set or (
                self.expected_cycle_ends_at is not None
                and self.expected_cycle_ends_at.tzinfo is None
            ):
                raise ValueError("reset_cycle_required")
        elif self.expected_cycle_ends_at is not None:
            raise ValueError("reset_cycle_not_applicable")
        values = (self.days, self.price, self.currency)
        if self.action == "renew":
            if any(value is None for value in values):
                raise ValueError("renewal_terms_required")
        elif any(value is not None for value in values):
            raise ValueError("renewal_terms_not_applicable")
        recovery = (self.verified_total_bytes, self.expected_raw_bytes, self.evidence)
        if self.action == "reconcile_usage":
            if any(value is None for value in recovery):
                raise ValueError("reconciliation_evidence_required")
        elif any(value is not None for value in recovery):
            raise ValueError("reconciliation_not_applicable")
        return self

    def request_values(self) -> dict[str, Any]:
        # Preserve existing idempotency fingerprints for pause/resume/renew requests.
        exclude = set() if self.action == "reset_usage" else {"expected_cycle_ends_at"}
        if self.action != "reconcile_usage":
            exclude.update({"verified_total_bytes", "expected_raw_bytes", "evidence"})
        return self.model_dump(mode="json", exclude=exclude)
