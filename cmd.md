cd /d C:\Users\prabh\OneDrive\Desktop\Predicta_AI
.venv\Scripts\activate.bat
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload



cd /d C:\Users\prabh\OneDrive\Desktop\Predicta_AI
.venv\Scripts\activate.bat
python -m app.jobs.worker




cd /d C:\Users\prabh\OneDrive\Desktop\Predicta_AI\frontend
npm run dev -- --host



cd /d C:\Users\prabh\OneDrive\Desktop\Predicta_AI\mobile_app
"%LOCALAPPDATA%\flutter\bin\flutter.bat" run -d chrome --web-port 5174