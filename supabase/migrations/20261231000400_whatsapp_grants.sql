-- 20261231000300 created the WhatsApp tables without table privileges for the server role, so
-- saving the connection failed with 42501 (permission denied). Same pattern as student_pins and
-- request_events: the server (service_role) gets full access; RLS still keeps browsers out.
grant all on public.whatsapp_connection to service_role;
grant all on public.whatsapp_messages to service_role;
-- Staff read the message log through RLS policy whatsapp_messages_select_staff.
grant select on public.whatsapp_messages to authenticated;
