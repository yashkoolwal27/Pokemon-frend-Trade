# Supabase & Google OAuth Setup Guide

Your Supabase project **`Pokemon-frend-Trade`** (`phsjrdslnlfkpiuepyqs`) is already wired in [js/config.js](../js/config.js) and the database schema, RLS policies, Realtime chat, and matching RPCs in [supabase/schema.sql](../supabase/schema.sql) have been applied.

To enable **Continue with Google** for live users:

## 1. Create a Google OAuth Client ID
1. Open [Google Cloud Console → Auth Platform → Clients](https://console.cloud.google.com/auth/clients).
2. Click **Create client** → **Web application**.
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:8080` *(for local testing)*
   - `https://yashkoolwal27.github.io` *(if hosting on GitHub Pages)*
4. Under **Authorized redirect URIs**, add your Supabase callback URL:
   - `https://phsjrdslnlfkpiuepyqs.supabase.co/auth/v1/callback`
5. Click **Create** and copy the **Client ID** and **Client Secret**.

## 2. Enable Google Provider in Supabase
1. Open your Supabase Dashboard → **Authentication → Sign In / Providers → Google**.
2. Toggle **Enable Sign in with Google** ON.
3. Paste your Google **Client ID** and **Client Secret** and click **Save**.

## 3. Add Allowed Redirect URLs in Supabase
1. Go to **Authentication → URL Configuration**.
2. Set **Site URL** to `http://localhost:8080/index.html` *(or your GitHub Pages URL `https://yashkoolwal27.github.io/Pokemon-frend-Trade/`)*.
3. Add both to **Redirect URLs**:
   - `http://localhost:8080/**`
   - `https://yashkoolwal27.github.io/Pokemon-frend-Trade/**`

## 4. Test Google Auth Locally
Because Google OAuth cannot redirect back to `file://`, run:
```powershell
powershell -ExecutionPolicy Bypass -File .\start_local_server.ps1
```
Then open **http://localhost:8080/index.html** and click **Continue with Google**.
