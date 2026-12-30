import uuid
from typing import TypedDict, Any
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.memory import MemorySaver
from .tools import tool_check_local_stock, tool_find_neighbor_banks, tool_draft_notice

class SOSState(TypedDict, total=False):
    triage_id: str
    request_type: str
    facility_id: int
    requisition_id: int
    abo_group: str
    rh_factor: str
    component_type: str
    requested_qty: int
    reserved_count: int
    neighbor_banks: list[dict[str, Any]]
    escalation_plan: dict[str, Any]
    status: str
    actions: list[dict[str, Any]]


def node_check_local(state: SOSState) -> SOSState:
    stock = tool_check_local_stock(
        state['facility_id'], state['abo_group'], state['rh_factor'], state['component_type']
    )
    actions = list(state.get('actions') or [])
    actions.append({'node': 'check_local', 'result': stock})
    # reserved_count comes from the request (already reserved atomically by Express)
    return {**state, 'actions': actions}


def route_after_check(state: SOSState) -> str:
    if int(state.get('reserved_count', 0)) >= int(state.get('requested_qty', 0)):
        return 'end'
    return 'find_neighbors'


def node_find_neighbors(state: SOSState) -> SOSState:
    neighbors = tool_find_neighbor_banks(
        state['facility_id'], state['abo_group'], state['rh_factor'], state['component_type']
    )
    actions = list(state.get('actions') or [])
    actions.append({'node': 'find_neighbors', 'count': len(neighbors)})
    return {**state, 'neighbor_banks': neighbors, 'actions': actions}


def node_draft_plan(state: SOSState) -> SOSState:
    notice = tool_draft_notice(state)
    need = max(0, int(state['requested_qty']) - int(state['reserved_count']))
    plan = {
        'requisition_id': state['requisition_id'],
        'facility_id': state['facility_id'],
        'shortfall': need,
        'recommended_banks': (state.get('neighbor_banks') or [])[:3],
        'draft_notice': notice,
        'requires_human_approval': True,
    }
    actions = list(state.get('actions') or [])
    actions.append({'node': 'draft_plan', 'shortfall': need})
    return {**state, 'escalation_plan': plan, 'status': 'AWAITING_APPROVAL', 'actions': actions}


def build_graph():
    g = StateGraph(SOSState)
    g.add_node('check_local', node_check_local)
    g.add_node('find_neighbors', node_find_neighbors)
    g.add_node('draft_plan', node_draft_plan)

    g.set_entry_point('check_local')
    g.add_conditional_edges('check_local', route_after_check, {'end': END, 'find_neighbors': 'find_neighbors'})
    g.add_edge('find_neighbors', 'draft_plan')
    g.add_edge('draft_plan', END)  # pauses here in AWAITING_APPROVAL; resume via /approve

    memory = MemorySaver()
    # interrupt before END not needed because we stop at draft_plan -> END with AWAITING_APPROVAL status
    # Human gate enforced by status + separate approve endpoint that resumes/logs.
    return g.compile(checkpointer=memory)


graph = build_graph()


def new_triage_id() -> str:
    return f"triage_{uuid.uuid4().hex[:12]}"
