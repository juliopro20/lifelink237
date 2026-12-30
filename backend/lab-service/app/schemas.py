from pydantic import BaseModel, Field
from typing import Optional, Literal, Any

class TriageRequest(BaseModel):
    requisitionId: int = Field(..., gt=0)
    facilityId: int = Field(..., gt=0)
    aboGroup: Literal['O', 'A', 'B', 'AB']
    rhFactor: Literal['POS', 'NEG']
    componentType: Literal['WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP']
    requestedQty: int = Field(..., gt=0)
    reservedCount: int = Field(..., ge=0)

class TriageState(BaseModel):
    triageId: str
    request_type: str = 'EMERGENCY_SOS'
    facility_id: int
    requisition_id: int
    abo_group: str
    rh_factor: str
    component_type: str
    requested_qty: int
    reserved_count: int
    neighbor_banks: list[dict[str, Any]] = []
    escalation_plan: dict[str, Any] = {}
    status: Literal['RUNNING', 'AWAITING_APPROVAL', 'APPROVED', 'COMPLETED'] = 'RUNNING'
    actions: list[dict[str, Any]] = []

class ApproveRequest(BaseModel):
    approvedBy: str
    approved: bool = True
    note: Optional[str] = None
