import 'package:flutter_test/flutter_test.dart';
import 'package:predicta_ai_mobile/core/config.dart';

void main() {
  test('AppConfig has safe default upload size limit', () {
    expect(AppConfig.maxUploadSizeMb, greaterThan(0));
  });
}
