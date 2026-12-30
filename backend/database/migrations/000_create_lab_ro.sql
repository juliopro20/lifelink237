CREATE USER IF NOT EXISTS 'lifelink_ro'@'%' IDENTIFIED BY 'lifelink_ro_pw';
GRANT SELECT ON lifelink_237.* TO 'lifelink_ro'@'%';
FLUSH PRIVILEGES;
