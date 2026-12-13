-- Companies switch optional modules on or off. Choosing modules is setup work, so the company's
-- system administrator can do it as well as the CEO. Adds only what is missing; nothing is removed.
INSERT INTO permissions (code, module, action, description, sensitivity)
SELECT 'company.modules', 'company', 'configure', 'Switch the company''s modules on or off', 'technical'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'company.modules');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.code IN ('SYSTEM_ADMINISTRATOR', 'CEO')
  AND p.code = 'company.modules'
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
