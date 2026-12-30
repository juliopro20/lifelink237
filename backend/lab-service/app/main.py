import os
from fastapi import FastAPI, HTTPException
from .schemas import TriageRequest, ApproveRequest
from .graph import graph, new_triage_id

app = FastAPI(title='LifeLink 237 Lab/Agent Service', version='0.1.0')

# In-memory store for triage states (backed by graph checkpoints keyed by thread_id).
# Uses in-memory checkpoints (MemorySaver).
TRIAGE_STORE: dict[str, dict] = {}


@app.get('/health')
def health():
    return {'status': 'ok', 'service': 'lab-service'}


@app.post('/agents/sos-triage')
def sos_triage(req: TriageRequest):
    triage_id = new_triage_id()
    state = {
        'triage_id': triage_id,
        'request_type': 'EMERGENCY_SOS',
        'facility_id': req.facilityId,
        'requisition_id': req.requisitionId,
        'abo_group': req.aboGroup,
        'rh_factor': req.rhFactor,
        'component_type': req.componentType,
        'requested_qty': req.requestedQty,
        'reserved_count': req.reservedCount,
        'neighbor_banks': [],
        'escalation_plan': {},
        'status': 'RUNNING',
        'actions': [],
    }
    config = {'configurable': {'thread_id': triage_id}}
    try:
        result = graph.invoke(state, config=config)
    except Exception as e:
        # Fallback: deterministic plan without DB-neighbor lookup failure blocking response
        result = {**state, 'status': 'AWAITING_APPROVAL', 'escalation_plan': {
            'requisition_id': req.requisitionId,
            'facility_id': req.facilityId,
            'shortfall': max(0, req.requestedQty - req.reservedCount),
            'recommended_banks': [],
            'draft_notice': f"EMERGENCY SOS: {req.aboGroup}{'-' if req.rhFactor == 'NEG' else '+'} {req.componentType} shortfall {max(0, req.requestedQty-req.reservedCount)}. Human approval required.",
            'requires_human_approval': True,
            'fallback': True,
            'error': str(e),
        }, 'actions': state['actions'] + [{'node': 'fallback', 'error': str(e)}]}
    TRIAGE_STORE[triage_id] = result
    return {'triage_id': triage_id, 'state': result}


@app.get('/agents/sos-triage/{triage_id}')
def get_triage(triage_id: str):
    state = TRIAGE_STORE.get(triage_id)
    if not state:
        raise HTTPException(status_code=404, detail='Triage not found')
    return {'triage_id': triage_id, 'state': state}


@app.post('/agents/sos-triage/{triage_id}/approve')
def approve_triage(triage_id: str, body: ApproveRequest):
    state = TRIAGE_STORE.get(triage_id)
    if not state:
        raise HTTPException(status_code=404, detail='Triage not found')
    if state.get('status') not in ('AWAITING_APPROVAL', 'APPROVED'):
        raise HTTPException(status_code=409, detail=f"Triage not awaiting approval (status={state.get('status')})")

    if not body.approved:
        state['status'] = 'COMPLETED'
        state.setdefault('actions', []).append({'node': 'human_gate', 'approved': False, 'by': body.approvedBy, 'note': body.note})
        TRIAGE_STORE[triage_id] = state
        return {'triage_id': triage_id, 'state': state}

    # Human approved: mark approved/completed. Actual external broadcast is performed by a notifier
    # adapter (out of scope of this read-only agent) and MUST only happen after this gate.
    state['status'] = 'APPROVED'
    state.setdefault('actions', []).append({'node': 'human_gate', 'approved': True, 'by': body.approvedBy, 'note': body.note})
    state.setdefault('escalation_plan', {})['approved_by'] = body.approvedBy
    state.setdefault('escalation_plan', {})['approved'] = True
    TRIAGE_STORE[triage_id] = state
    return {'triage_id': triage_id, 'state': state}
