import 'dart:convert';
import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class PredictionsPage extends StatefulWidget {
  const PredictionsPage({super.key});

  @override
  State<PredictionsPage> createState() => _PredictionsPageState();
}

class _PredictionsPageState extends State<PredictionsPage> {
  final _api = PredictaApiClient();
  final _rowsController = TextEditingController(text: '[{"feature_1": 1.0}]');
  List<dynamic> _models = [];
  String? _selectedModelId;
  String? _output;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadModels();
  }

  @override
  void dispose() {
    _rowsController.dispose();
    super.dispose();
  }

  Future<void> _loadModels() async {
    try {
      final items = await _api.listModels();
      if (mounted) {
        setState(() {
          _models = items;
          if (items.isNotEmpty) _selectedModelId = (items.first as Map)['id']?.toString();
        });
      }
    } catch (_) {}
  }

  Future<void> _runPredict() async {
    if (_selectedModelId == null) return;
    setState(() { _busy = true; _output = null; });
    try {
      final decoded = jsonDecode(_rowsController.text) as List<dynamic>;
      final rows = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      final res = await _api.predict(_selectedModelId!, rows);
      setState(() => _output = const JsonEncoder.withIndent('  ').convert(res));
    } catch (e) {
      setState(() => _output = 'Error: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Run Predictions', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _selectedModelId,
          decoration: const InputDecoration(labelText: 'Select Model', border: OutlineInputBorder()),
          items: [
            for (final m in _models)
              DropdownMenuItem(
                value: (m as Map)['id'].toString(),
                child: Text(m['name']?.toString() ?? 'Model'),
              ),
          ],
          onChanged: (v) => setState(() => _selectedModelId = v),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _rowsController,
          maxLines: 4,
          decoration: const InputDecoration(labelText: 'Input Rows (JSON array)', border: OutlineInputBorder()),
        ),
        const SizedBox(height: 12),
        FilledButton(onPressed: _busy ? null : _runPredict, child: Text(_busy ? 'Predicting...' : 'Predict')),
        if (_output != null) ...[
          const SizedBox(height: 16),
          SelectableText(_output!, style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
        ],
      ],
    );
  }
}
