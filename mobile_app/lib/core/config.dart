import 'package:flutter_dotenv/flutter_dotenv.dart';

class AppConfig {
  static String? _env(String key) => dotenv.isInitialized ? dotenv.env[key]?.trim() : null;

  static String get supabaseUrl => _env('SUPABASE_URL') ?? '';
  static String get supabaseAnonKey => _env('SUPABASE_ANON_KEY') ?? '';
  static String get apiBaseUrl {
    final raw = _env('API_BASE_URL') ?? 'http://localhost:8000';
    return raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
  }

  static int get maxUploadSizeMb {
    final parsed = int.tryParse(_env('MAX_UPLOAD_SIZE_MB') ?? '');
    return (parsed != null && parsed > 0) ? parsed : 25;
  }

  static bool get isSupabaseConfigured =>
      supabaseUrl.isNotEmpty &&
      supabaseAnonKey.isNotEmpty &&
      !supabaseUrl.contains('your-project');
}
