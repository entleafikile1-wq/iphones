-- Run AFTER you create your admin user in Supabase (Authentication > Users > Add user).
-- Replace the email with the one you used.
insert into admins (user_id) select id from auth.users where email = 'YOUR_EMAIL_HERE';
