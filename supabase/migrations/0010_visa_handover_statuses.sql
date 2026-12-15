-- Run this file ALONE first and let it finish (Postgres will not use new enum values until they are committed).
-- booked: the Visa team booked the appointment and the case went back to the submitting Sales agent.
-- client_notified: the Sales agent confirmed they told the client about the appointment.
alter type case_status add value if not exists 'booked';
alter type case_status add value if not exists 'client_notified';
