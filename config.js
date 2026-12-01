// ---------------------------------------------------------------
// Fill these in after creating your Supabase project (see README.md).
// Supabase dashboard → Project Settings → API.
//
// The anon key is MEANT to be public — it is safe to commit to GitHub.
// The security rules in supabase/schema.sql are what protect your data.
// Never put the "service_role" key here.
// ---------------------------------------------------------------

export const SUPABASE_URL = 'https://YOUR-PROJECT-ID.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR-ANON-PUBLIC-KEY';

// Supabase logins need an email, so usernames are turned into "username@EMAIL_DOMAIN"
// behind the scenes. No email is ever sent. If signup says the email is invalid,
// change this to a domain you own.
export const EMAIL_DOMAIN = 'fitcrew-app.com';

export const SITE_NAME = 'FitCrew';
