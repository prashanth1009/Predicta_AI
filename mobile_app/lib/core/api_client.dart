import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:supabase_flutter/supabase_flutter.dart' hide MultipartFile;
import 'config.dart';

class ApiException implements Exception {
  final int? statusCode;
  final String message;
  final bool isSuspended;
  final bool isUnauthorized;

  ApiException(
    this.message, {
    this.statusCode,
    this.isSuspended = false,
    this.isUnauthorized = false,
  });

  @override
  String toString() => message;
}

class PredictaApiClient {
  PredictaApiClient({Dio? dio})
      : _dio = dio ??
            Dio(BaseOptions(
              baseUrl: AppConfig.apiBaseUrl,
              connectTimeout: const Duration(seconds: 15),
              receiveTimeout: const Duration(seconds: 60),
            ));

  final Dio _dio;

  Map<String, String> _authHeaders() {
    final token = Supabase.instance.client.auth.currentSession?.accessToken;
    if (token == null || token.isEmpty) {
      throw ApiException('Session expired. Please sign in again.', statusCode: 401, isUnauthorized: true);
    }
    return {'Authorization': 'Bearer $token'};
  }

  ApiException _mapError(DioException e) {
    final status = e.response?.statusCode;
    final data = e.response?.data;
    String detail = e.message ?? 'Request failed';
    if (data is Map && data['detail'] != null) {
      detail = data['detail'].toString();
    }
    final isSuspended = status == 403 && detail.toLowerCase().contains('suspended');
    final isUnauthorized = status == 401;
    return ApiException(detail, statusCode: status, isSuspended: isSuspended, isUnauthorized: isUnauthorized);
  }

  Future<Map<String, dynamic>> fetchHealth() async {
    try {
      final res = await _dio.get('/api/v1/health');
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> fetchProfileMe() async {
    try {
      final res = await _dio.get('/api/v1/profiles/me', options: Options(headers: _authHeaders()));
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> updateProfileMe({String? fullName, String? avatarUrl}) async {
    final payload = <String, dynamic>{};
    if (fullName != null) payload['full_name'] = fullName.trim();
    if (avatarUrl != null) payload['avatar_url'] = avatarUrl.trim();
    try {
      final res = await _dio.patch(
        '/api/v1/profiles/me',
        data: payload,
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> fetchDashboard() async {
    try {
      final res = await _dio.get('/api/v1/dashboard', options: Options(headers: _authHeaders()));
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<List<dynamic>> listDatasets({int limit = 25, int offset = 0}) async {
    try {
      final res = await _dio.get(
        '/api/v1/datasets',
        queryParameters: {'limit': limit, 'offset': offset},
        options: Options(headers: _authHeaders()),
      );
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> previewDataset(String datasetId) async {
    try {
      final res = await _dio.get(
        '/api/v1/datasets/$datasetId/preview',
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> uploadDatasetBytes(String filename, Uint8List bytes) async {
    try {
      final form = FormData.fromMap({
        'file': MultipartFile.fromBytes(bytes, filename: filename),
      });
      final res = await _dio.post(
        '/api/v1/datasets/upload',
        data: form,
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<void> deleteDataset(String datasetId) async {
    try {
      await _dio.delete('/api/v1/datasets/$datasetId', options: Options(headers: _authHeaders()));
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> processDataset({
    required String datasetId,
    String missingStrategy = 'leave',
    bool removeDuplicates = false,
  }) async {
    try {
      final res = await _dio.post(
        '/api/v1/processing/process',
        data: {
          'dataset_id': datasetId,
          'missing_strategy': missingStrategy,
          'remove_duplicates': removeDuplicates,
          'convert_numeric': <String>[],
        },
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<List<dynamic>> listModels() async {
    try {
      final res = await _dio.get('/api/v1/ml/models', options: Options(headers: _authHeaders()));
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> trainModel(Map<String, dynamic> payload) async {
    try {
      final res = await _dio.post(
        '/api/v1/ml/train',
        data: payload,
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> predict(String modelId, List<Map<String, dynamic>> inputRows) async {
    try {
      final res = await _dio.post(
        '/api/v1/ml/predict',
        data: {'model_id': modelId, 'input_rows': inputRows},
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<List<dynamic>> listPredictions() async {
    try {
      final res = await _dio.get('/api/v1/ml/predictions', options: Options(headers: _authHeaders()));
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> getFeatureImportance(String modelId) async {
    try {
      final res = await _dio.get(
        '/api/v1/ml/models/$modelId/feature-importance',
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> getActualVsPredicted(String modelId) async {
    try {
      final res = await _dio.get(
        '/api/v1/ml/models/$modelId/actual-vs-predicted',
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<List<dynamic>> listReports() async {
    try {
      final res = await _dio.get('/api/v1/reports', options: Options(headers: _authHeaders()));
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> createReport(String title, {String? datasetId}) async {
    try {
      final res = await _dio.post(
        '/api/v1/reports',
        data: {'title': title, if (datasetId != null) 'dataset_id': datasetId},
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> getReportDownloadUrl(String reportId) async {
    try {
      final res = await _dio.get(
        '/api/v1/reports/$reportId/download',
        options: Options(headers: _authHeaders()),
      );
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<Map<String, dynamic>> fetchReportJson(String signedUrl) async {
    final res = await Dio().get<dynamic>(signedUrl);
    if (res.data is Map) {
      return Map<String, dynamic>.from(res.data as Map);
    }
    if (res.data is String) {
      return Map<String, dynamic>.from(jsonDecode(res.data as String) as Map);
    }
    return {};
  }

  Future<List<dynamic>> listNotifications() async {
    try {
      final res = await _dio.get('/api/v1/notifications', options: Options(headers: _authHeaders()));
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }

  Future<List<dynamic>> listAdminUsers() async {
    try {
      final res = await _dio.get('/api/v1/admin/users', options: Options(headers: _authHeaders()));
      return List<dynamic>.from((res.data as Map)['items'] ?? []);
    } on DioException catch (e) {
      throw _mapError(e);
    }
  }
}
