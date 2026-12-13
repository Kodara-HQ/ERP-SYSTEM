-- BAJOGO ENTERPRISE website: its own database and role, separate from the ERP's.
-- Run once as the postgres superuser, with the password you put in website/server/.env:
--   sudo -u postgres psql -v pw='the-password' -f deploy/postgres-setup-website.sql

CREATE ROLE bajogo_site LOGIN PASSWORD :'pw';
CREATE DATABASE bajogo_website OWNER bajogo_site ENCODING 'UTF8';
REVOKE ALL ON DATABASE bajogo_website FROM PUBLIC;
GRANT ALL ON DATABASE bajogo_website TO bajogo_site;
