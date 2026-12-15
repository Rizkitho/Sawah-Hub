-- Run this file ALONE first and let it finish. Postgres will not let a new enum value be used until it is committed.
alter type user_role add value if not exists 'visa_manager';
