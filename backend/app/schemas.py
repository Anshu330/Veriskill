import re
from typing import Any, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


def validate_strong_password(password: str) -> str:
    if len(password or "") < 6:
        raise ValueError("Password must be at least 6 characters long.")
    return password


def validate_phone_number(phone: str) -> str:
    raw = (phone or "").strip()
    if not raw:
        return ""
    cleaned = re.sub(r"[\s\-()]", "", raw)
    if not re.match(r"^\+?[1-9]\d{9,14}$", cleaned):
        raise ValueError("Enter a valid phone number (10–15 digits, optional leading +).")
    return cleaned


class RegisterRequest(BaseModel):
    role: Literal["student", "recruiter"]
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    phone: Optional[str] = ""
    company: Optional[str] = None
    designation: Optional[str] = None

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return s

    @field_validator("password")
    @classmethod
    def check_pw(cls, v: str) -> str:
        return validate_strong_password(v)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: Optional[str]) -> str:
        return validate_phone_number(v or "")


class LoginRequest(BaseModel):
    role: Literal["student", "recruiter"]
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class DemoLoginRequest(BaseModel):
    role: Literal["student", "recruiter"]


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=32)
    location: Optional[str] = Field(default=None, max_length=120)
    headline: Optional[str] = Field(default=None, max_length=160)
    college: Optional[str] = Field(default=None, max_length=180)
    availability: Optional[str] = Field(default=None, max_length=120)
    company: Optional[str] = Field(default=None, max_length=160)
    designation: Optional[str] = Field(default=None, max_length=160)
    college_blind_mode: Optional[bool] = None
    preferred_language: Optional[Literal["en", "hi", "kn"]] = None
    preferred_theme: Optional[Literal["dark", "light"]] = None
    pass_threshold: Optional[int] = Field(default=None, ge=50, le=90)

    @field_validator("phone")
    @classmethod
    def check_optional_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return validate_phone_number(v)


class StartAssessmentRequest(BaseModel):
    round_number: Literal[1, 2]
    domain_id: Optional[str] = None
    pass_threshold: Optional[int] = Field(default=None, ge=50, le=90)


class ProctorEventRequest(BaseModel):
    event_type: str = Field(..., min_length=2, max_length=64)
    severity: Literal["Normal", "Warning", "Critical"]
    message: str = Field(..., min_length=2, max_length=300)
    source: Literal["camera", "microphone", "tab", "system"] = "camera"
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    occurred_at: Optional[str] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class SubmitAssessmentRequest(BaseModel):
    answers: dict[str, int] = Field(default_factory=dict)
    time_taken_seconds: int = Field(default=60, ge=0, le=7200)
    auto_submitted: bool = False
    termination_reason: str = ""
    termination_timestamp: Optional[str] = None
    proctoring_summary: Optional[dict[str, Any]] = None


class DisputeRequest(BaseModel):
    note: str = Field(..., min_length=3, max_length=800)


class RoadmapToggleRequest(BaseModel):
    completed: bool


class DemoStateRequest(BaseModel):
    action: Literal["fail_r1", "pass_r1", "pass_r2", "reset"]
