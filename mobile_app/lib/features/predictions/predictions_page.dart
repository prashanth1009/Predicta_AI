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
  final Map<String, TextEditingController> _fieldControllers = {};
  List<dynamic> _models = [];
  List<dynamic> _history = [];
  String? _selectedModelId;
  List<Map<String, dynamic>> _featureSchema = [];
  Set<String> _numericSet = {};
  String? _targetColumn;
  List<dynamic> _predictedValues = [];
  String? _output;
  bool _busy = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    for (final c in _fieldControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _applyModelSelection(String? modelId) {
    _selectedModelId = modelId;
    final selected = _models.cast<Map>().where((m) => m['id'].toString() == modelId).firstOrNull;
    _targetColumn = selected?['target_column']?.toString() ?? selected?['target']?.toString();
    final rawSchema = List<dynamic>.from((selected?['feature_schema'] ?? const <dynamic>[]) as List);
    _featureSchema = rawSchema.map((e) => Map<String, dynamic>.from(e as Map)).toList();

    final metadata = selected?['metadata'] is Map ? Map<String, dynamic>.from(selected!['metadata'] as Map) : <String, dynamic>{};
    final featureTypes = metadata['feature_types'] is Map ? Map<String, dynamic>.from(metadata['feature_types'] as Map) : <String, dynamic>{};
    _numericSet = Set<String>.from((featureTypes['numerical'] ?? const <dynamic>[]) as List);

    for (final c in _fieldControllers.values) {
      c.dispose();
    }
    _fieldControllers.clear();
    for (final item in _featureSchema) {
      final name = item['name']?.toString() ?? '';
      if (name.isNotEmpty) {
        _fieldControllers[name] = TextEditingController();
      }
    }
  }

  Future<void> _loadData() async {
    try {
      final results = await Future.wait([_api.listModels(), _api.listPredictions()]);
      final items = results[0];
      final preds = results[1];
      if (mounted) {
        setState(() {
          _models = items;
          _history = preds;
          if (items.isNotEmpty && _selectedModelId == null) {
            _applyModelSelection((items.first as Map)['id']?.toString());
          }
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() { _output = 'Error loading models: $e'; _loading = false; });
    }
  }

  dynamic _parseValue(String name, String raw) {
    final trimmed = raw.trim();
    if (_numericSet.contains(name)) {
      return num.tryParse(trimmed) ?? trimmed;
    }
    return num.tryParse(trimmed) ?? trimmed;
  }

  Future<void> _runPredict() async {
    if (_selectedModelId == null) return;
    setState(() { _busy = true; _output = null; });
    try {
      final row = <String, dynamic>{};
      for (final item in _featureSchema) {
        final name = item['name']?.toString() ?? '';
        if (name.isNotEmpty) {
          row[name] = _parseValue(name, _fieldControllers[name]?.text ?? '');
        }
      }
      final res = await _api.predict(_selectedModelId!, [row]);
      final preds = await _api.listPredictions();
      if (mounted) {
        setState(() {
          _predictedValues = List<dynamic>.from((res['predictions'] ?? const <dynamic>[]) as List);
          _output = const JsonEncoder.withIndent('  ').convert(res);
          _history = preds;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _output = 'Error: $e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 720),
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Run Predictions', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _selectedModelId,
              decoration: const InputDecoration(labelText: 'Select Trained Model', border: OutlineInputBorder()),
              items: [
                for (final m in _models)
                  DropdownMenuItem(
                    value: (m as Map)['id'].toString(),
                    child: Text('${m['name'] ?? 'Model'} (${m['problem_type'] ?? ''})'),
                  ),
              ],
              onChanged: (v) => setState(() => _applyModelSelection(v)),
            ),
            const SizedBox(height: 16),
            if (_featureSchema.isEmpty)
              const Text('Select a trained model to see its required input feature fields.')
            else ...[
              Text('Feature Inputs', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 10),
              for (final item in _featureSchema) ...[
                Builder(builder: (context) {
                  final name = item['name']?.toString() ?? '';
                  final isNum = _numericSet.contains(name) || item['type'] == 'numerical';
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: TextField(
                      controller: _fieldControllers[name],
                      keyboardType: isNum ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.text,
                      decoration: InputDecoration(
                        labelText: '$name (${isNum ? 'number' : 'text'})',
                        hintText: isNum ? 'e.g. 42.5' : 'Enter $name',
                        border: const OutlineInputBorder(),
                      ),
                    ),
                  );
                }),
              ],
            ],
            const SizedBox(height: 8),
            FilledButton.icon(
              onPressed: _busy || _selectedModelId == null ? null : _runPredict,
              icon: const Icon(Icons.auto_awesome),
              label: Text(_busy ? 'Predicting...' : 'Run Prediction'),
            ),
            if (_predictedValues.isNotEmpty) ...[
              const SizedBox(height: 16),
              Card(
                color: const Color(0xFF10253A),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _targetColumn != null && _targetColumn!.isNotEmpty
                            ? 'Predicted $_targetColumn'
                            : 'Prediction Output',
                        style: const TextStyle(color: Color(0xFF4CE0B3), fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        _predictedValues.map((v) => v is num ? v.toStringAsFixed(2) : v.toString()).join(', '),
                        style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            if (_output != null) ...[
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: SelectableText(_output!, style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                ),
              ),
            ],
            if (_history.isNotEmpty) ...[
              const SizedBox(height: 24),
              Text('Recent Predictions', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              for (final p in _history.take(5))
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.history, color: Color(0xFF9D8CFF)),
                    title: Text('Prediction ${(p as Map)['id']?.toString().substring(0, 8) ?? ''}'),
                    subtitle: Text(jsonEncode(p['predicted_output'] ?? p['output_data'] ?? p)),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
