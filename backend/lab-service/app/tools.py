from .db import query_all


def tool_check_local_stock(facility_id: int, abo_group: str, rh_factor: str, component_type: str) -> dict:
    rows = query_all(
        """
        SELECT facility_id,
               COUNT(*) AS available_units,
               MIN(expires_at) AS earliest_expiry
          FROM bb_blood_units
         WHERE facility_id = %s
           AND status = 'AVAILABLE'
           AND abo_group = %s
           AND rh_factor = %s
           AND component_type = %s
           AND expires_at > NOW()
         GROUP BY facility_id
        """,
        (facility_id, abo_group, rh_factor, component_type),
    )
    if not rows:
        return {'facility_id': facility_id, 'available_units': 0, 'earliest_expiry': None}
    r = rows[0]
    return {
        'facility_id': r['facility_id'],
        'available_units': int(r['available_units']),
        'earliest_expiry': str(r['earliest_expiry']) if r['earliest_expiry'] else None,
    }


def tool_find_neighbor_banks(facility_id: int, abo_group: str, rh_factor: str, component_type: str, limit: int = 5) -> list[dict]:
    rows = query_all(
        """
        SELECT f2.facility_id, f2.facility_name, f2.city, f2.region,
               COUNT(u.unit_id) AS available_units,
               MIN(u.expires_at) AS earliest_expiry,
               (6371 * ACOS(LEAST(1,
                 COS(RADIANS(origin.latitude)) * COS(RADIANS(f2.latitude)) *
                 COS(RADIANS(f2.longitude) - RADIANS(origin.longitude)) +
                 SIN(RADIANS(origin.latitude)) * SIN(RADIANS(f2.latitude))
               ))) AS distance_km
          FROM bb_facilities origin
          JOIN bb_facilities f2 ON f2.facility_id <> origin.facility_id AND f2.is_active = TRUE
          LEFT JOIN bb_blood_units u
                 ON u.facility_id = f2.facility_id
                AND u.status = 'AVAILABLE'
                AND u.abo_group = %s
                AND u.rh_factor = %s
                AND u.component_type = %s
                AND u.expires_at > NOW()
         WHERE origin.facility_id = %s
           AND origin.latitude IS NOT NULL AND origin.longitude IS NOT NULL
           AND f2.latitude IS NOT NULL AND f2.longitude IS NOT NULL
         GROUP BY f2.facility_id, f2.facility_name, f2.city, f2.region, distance_km
         HAVING available_units > 0
         ORDER BY distance_km ASC, earliest_expiry ASC
         LIMIT %s
        """,
        (abo_group, rh_factor, component_type, facility_id, limit),
    )
    out = []
    for r in rows:
        out.append({
            'facility_id': r['facility_id'],
            'facility_name': r['facility_name'],
            'city': r['city'],
            'region': r['region'],
            'available_units': int(r['available_units']),
            'earliest_expiry': str(r['earliest_expiry']) if r['earliest_expiry'] else None,
            'distance_km': float(r['distance_km']) if r['distance_km'] is not None else None,
        })
    return out


def tool_draft_notice(state: dict) -> str:
    need = max(0, int(state['requested_qty']) - int(state['reserved_count']))
    banks = state.get('neighbor_banks') or []
    top = banks[:3]
    targets = ', '.join([f"{b['facility_name']} ({b['city']}, {b['available_units']} units, {round(b['distance_km'] or 0,1)}km)" for b in top]) or 'no nearby banks with stock'
    rh = '-' if state['rh_factor'] == 'NEG' else '+'
    return (
        f"EMERGENCY SOS: {state['abo_group']}{rh} {state['component_type']} needed. "
        f"Local reserved {state['reserved_count']}/{state['requested_qty']} (shortfall {need}). "
        f"Nearest candidate banks: {targets}. "
        f"Requesting facility_id={state['facility_id']} requisition_id={state['requisition_id']}. "
        f"Human approval required before any external escalation."
    )
