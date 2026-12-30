import os
import mysql.connector
from mysql.connector import pooling

_db_config = {
    'host': os.getenv('DB_HOST', 'localhost'),
    'port': int(os.getenv('DB_PORT', '3306')),
    'database': os.getenv('DB_NAME', 'lifelink_237'),
    'user': os.getenv('DB_USER', 'lifelink_ro'),  # SELECT-only user
    'password': os.getenv('DB_PASSWORD', ''),
}

_pool = None

def get_pool():
    global _pool
    if _pool is None:
        _pool = pooling.MySQLConnectionPool(pool_name='lab_ro_pool', pool_size=5, **_db_config)
    return _pool

def query_all(sql: str, params: tuple = ()):
    conn = get_pool().get_connection()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(sql, params)
        rows = cur.fetchall()
        cur.close()
        return rows
    finally:
        conn.close()
