import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';
import '../../core/realtime_sync.dart';

class ModelsPage extends StatefulWidget {
  const ModelsPage({super.key});

  @override
  State<ModelsPage> createState() => _ModelsPageState();
}

class _ModelsPageState extends State<ModelsPage> {
  final _api = PredictaApiClient();
  final _nameController = TextEditingController();

  List<dynamic> _models = [];
  List<dynamic> _datasets = [];
  List<String> _columns = [];
  Set<String> _selectedFeatures = {};
  String? _selectedDatasetId;
  String _problemType = 'regression';
  String _algorithm = 'linear';
  String? _targetColumn;

  bool _loading = true;
  bool _training = false;
  String? _feedback;
  bool _isError = false;
  RealtimeChannel? _channel;

  static const _algosByProblem = <String, List<(String, String)>>{
    'regression': [('linear', 'Linear Regression'), ('random_forest', 'Random Forest')],
    'classification': [('logistic', 'Logistic Regression'), ('random_forest', 'Random Forest')],
    'clustering': [('kmeans', 'K-Means Clustering')],
  };

  @override
  void initState() {
    super.initState();
    _load();
    _channel = subscribeToTable(
      channelName: 'models-sync',
      table: 'machine_learning_models',
      onChange: _load,
    );
  }

  @override
  void dispose() {
    _nameController.dispose();
    if (_channel != null) Supabase.instance.client.removeChannel(_channel!);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([_api.listModels(), _api.listDatasets()]);
      if (mounted) {
        setState(() {
          _models = results[0];
          _datasets = results[1];
          if (_datasets.isNotEmpty && _selectedDatasetId == null) {
            _onDatasetChanged((_datasets.first as Map)['id'].toString());
          }
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() { _feedback = e.toString(); _isError = true; _loading = false; });
    }
  }

  Future<void> _onDatasetChanged(String? datasetId) async {
    if (datasetId == null) return;
    setState(() {
      _selectedDatasetId = datasetId;
      _columns = [];
      _selectedFeatures = {};
      _targetColumn = null;
    });
    try {
      final preview = await _api.previewDataset(datasetId);
      final cols = List<String>.from((preview['columns'] ?? const <dynamic>[]) as List);
      if (mounted) {
        setState(() {
          _columns = cols;
          if (cols.length >= 2) {
            _targetColumn = cols.last;
            _selectedFeatures = cols.sublist(0, cols.length - 1).toSet();
          } else {
            _selectedFeatures = cols.toSet();
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _train() async {
    final name = _nameController.text.trim();
    if (_selectedDatasetId == null || name.isEmpty || _selectedFeatures.isEmpty) {
      setState(() {
        _isError = true;
        _feedback = 'Select a dataset, enter a model name, and pick at least 1 feature.';
      });
      return;
    }
    if (_problemType != 'clustering' && (_targetColumn == null || _selectedFeatures.contains(_targetColumn))) {
      setState(() {
        _isError = true;
        _feedback = 'Choose a target column that is not included in the feature list.';
      });
      return;
    }

    setState(() { _training = true; _feedback = null; });
    try {
      await _api.trainModel({
        'dataset_id': _selectedDatasetId,
        'name': name,
        'problem_type': _problemType,
        'algorithm': _algorithm,
        'features': _selectedFeatures.toList(),
        if (_problemType != 'clustering') 'target': _targetColumn,
        'test_size': 0.2,
        'random_state': 42,
        'clusters': 3,
      });
      _nameController.clear();
      await _load();
      if (mounted) {
        setState(() {
          _isError = false;
          _feedback = 'Model "$name" trained and synced.';
        });
      }
    } catch (e) {
      if (mounted) setState(() { _isError = true; _feedback = e.toString(); });
    } finally {
      if (mounted) setState(() => _training = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final algos = _algosByProblem[_problemType] ?? const [];

    return RefreshIndicator(
      onRefresh: _load,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 960),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text('ML Workspace', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              Text('Train models from your datasets or inspect trained models.', style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 13)),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text('Train New Model', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 14),
                      DropdownButtonFormField<String>(
                        initialValue: _selectedDatasetId,
                        decoration: const InputDecoration(labelText: 'Dataset', border: OutlineInputBorder()),
                        items: [
                          for (final ds in _datasets)
                            DropdownMenuItem(
                              value: (ds as Map)['id'].toString(),
                              child: Text(ds['filename']?.toString() ?? 'Dataset'),
                            ),
                        ],
                        onChanged: _onDatasetChanged,
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _nameController,
                        decoration: const InputDecoration(labelText: 'Model name', hintText: 'e.g. customer_churn_v1', border: OutlineInputBorder()),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: _problemType,
                              decoration: const InputDecoration(labelText: 'Problem Type', border: OutlineInputBorder()),
                              items: const [
                                DropdownMenuItem(value: 'regression', child: Text('Regression')),
                                DropdownMenuItem(value: 'classification', child: Text('Classification')),
                                DropdownMenuItem(value: 'clustering', child: Text('Clustering')),
                              ],
                              onChanged: (v) {
                                if (v == null) return;
                                setState(() {
                                  _problemType = v;
                                  _algorithm = _algosByProblem[v]!.first.$1;
                                });
                              },
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: algos.any((a) => a.$1 == _algorithm) ? _algorithm : algos.first.$1,
                              decoration: const InputDecoration(labelText: 'Algorithm', border: OutlineInputBorder()),
                              items: [
                                for (final (val, label) in algos)
                                  DropdownMenuItem(value: val, child: Text(label)),
                              ],
                              onChanged: (v) => setState(() => _algorithm = v ?? _algorithm),
                            ),
                          ),
                        ],
                      ),
                      if (_problemType != 'clustering' && _columns.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _targetColumn,
                          decoration: const InputDecoration(labelText: 'Target Column (to predict)', border: OutlineInputBorder()),
                          items: [
                            for (final col in _columns)
                              DropdownMenuItem(value: col, child: Text(col)),
                          ],
                          onChanged: (v) => setState(() {
                            _targetColumn = v;
                            _selectedFeatures.remove(v);
                          }),
                        ),
                      ],
                      if (_columns.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Text('Feature Columns', style: TextStyle(color: Colors.white.withValues(alpha: 0.75), fontSize: 13)),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            for (final col in _columns)
                              if (_problemType == 'clustering' || col != _targetColumn)
                                FilterChip(
                                  label: Text(col),
                                  selected: _selectedFeatures.contains(col),
                                  onSelected: (sel) => setState(() {
                                    if (sel) {
                                      _selectedFeatures.add(col);
                                    } else {
                                      _selectedFeatures.remove(col);
                                    }
                                  }),
                                ),
                          ],
                        ),
                      ],
                      if (_feedback != null) ...[
                        const SizedBox(height: 12),
                        Text(_feedback!, style: TextStyle(color: _isError ? const Color(0xFFFCA5A5) : const Color(0xFF4CE0B3))),
                      ],
                      const SizedBox(height: 14),
                      FilledButton.icon(
                        onPressed: _training ? null : _train,
                        icon: const Icon(Icons.model_training),
                        label: Text(_training ? 'Training...' : 'Train Model'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 22),
              Text('Trained Models (${_models.length})', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
              const SizedBox(height: 10),
              if (_models.isEmpty)
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Column(
                      children: [
                        Icon(Icons.psychology_outlined, size: 36, color: Color(0xFF5DA8FF)),
                        SizedBox(height: 8),
                        Text('No trained models yet', style: TextStyle(fontWeight: FontWeight.w600)),
                        SizedBox(height: 4),
                        Text('Train your first model above to run predictions.', style: TextStyle(color: Colors.white60, fontSize: 13)),
                      ],
                    ),
                  ),
                )
              else
                for (final m in _models)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.psychology, color: Color(0xFF4CE0B3)),
                      title: Text((m as Map)['name']?.toString() ?? 'Model', style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('${m['problem_type'] ?? ''} • ${m['algorithm'] ?? ''}'),
                      trailing: TextButton(
                        onPressed: () => context.go('/predictions'),
                        child: const Text('Predict →'),
                      ),
                    ),
                  ),
            ],
          ),
        ),
      ),
    );
  }
}
