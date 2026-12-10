# Predicta AI — Flutter App

Cross-platform Flutter client synchronized with the Predicta AI Supabase project (`supabase_flutter` Auth + Realtime) and FastAPI backend (`app/`).

## Setup & Run (PowerShell)

```powershell
Set-Location C:\Users\prabh\OneDrive\Desktop\Predicta_AI\mobile_app
Copy-Item .env.example .env
# Edit .env with your SUPABASE_URL, SUPABASE_ANON_KEY, and API_BASE_URL
flutter create .
flutter pub get
flutter run
```
