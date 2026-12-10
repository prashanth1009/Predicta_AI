import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';
import '../../core/realtime_sync.dart';

class ReportsPage extends StatefulWidget {
  const ReportsPage({super.key});

  @override
  State<ReportsPage> createState() => _ReportsPageState();
}

class _ReportsPageState extends State<ReportsPage> {
  final _api = PredictaApiClient();
  final _titleController = TextEditingController();
  List<dynamic> _reports = [];
  List<dynamic> _models = [];
  String? _selectedModelId;
  List<dynamic> _importance = [];
  List<dynamic> _actualVsPred = [];
  bool _loading = true;
  bool _creating = false;
  String? _error;
  RealtimeChannel? _channel;

  @override
  void initState() {
    super.initState();
    _load();
    _channel = subscribeToTable(channelName: 'reports-sync', table: 'reports', onChange: _load);
  }

  @override
  void dispose() {
    _titleController.dispose();
    if (_channel != null) Supabase.instance.client.removeChannel(_channel!);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final res = await Future.wait([_api.listReports(), _api.listModels()]);
      if (mounted) {
        setState(() {
          _reports = res[0];
          _models = res[1];
          if (_models.isNotEmpty && _selectedModelId == null) {
            _loadModelCharts((_models.first as Map)['id'].toString());
          }
          _loading = false;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  Future<void> _loadModelCharts(String modelId) async {
    setState(() {
      _selectedModelId = modelId;
      _importance = [];
      _actualVsPred = [];
    });
    try {
      final imp = await _api.getFeatureImportance(modelId);
      if (mounted) setState(() => _importance = List<dynamic>.from(imp['items'] ?? []));
    } catch (_) {}
    try {
      final avp = await _api.getActualVsPredicted(modelId);
      if (mounted) setState(() => _actualVsPred = List<dynamic>.from(avp['points'] ?? avp['items'] ?? []));
    } catch (_) {}
  }

  Future<void> _createReport() async {
    final title = _titleController.text.trim();
    if (title.isEmpty) return;
    setState(() => _creating = true);
    try {
      await _api.createReport(title);
      _titleController.clear();
      await _load();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _downloadReport(String reportId, String title) async {
    try {
      final res = await _api.getReportDownloadUrl(reportId);
      final url = (res['url'] ?? res['download_url'] ?? '').toString();
      Map<String, dynamic> parsed = {};
      if (url.isNotEmpty) {
        parsed = await _api.fetchReportJson(url);
      }
      if (!mounted) return;
      final dataset = parsed['dataset'] is Map ? Map<String, dynamic>.from(parsed['dataset'] as Map) : null;
      final analysis = parsed['analysis'] is Map ? Map<String, dynamic>.from(parsed['analysis'] as Map) : null;
      final counts = analysis?['workspace_counts'] is Map ? Map<String, dynamic>.from(analysis!['workspace_counts'] as Map) : null;

      final plainLines = <String>[
        'Predicta AI Report: $title',
        'Generated: ${parsed['generated_at']?.toString().split('.').first ?? 'N/A'}',
        if (dataset != null) 'Dataset: ${dataset['filename']} (${dataset['rows']} rows, ${dataset['columns']} cols)',
        if (counts != null)
          'Workspace: ${counts['datasets'] ?? 0} datasets, ${counts['machine_learning_models'] ?? 0} models, ${counts['prediction_results'] ?? 0} predictions',
      ];
      final plainText = plainLines.join('\n');

      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('Report: $title'),
          content: SizedBox(
            width: 480,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Generated: ${parsed['generated_at']?.toString().split('.').first ?? 'N/A'}', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                  const SizedBox(height: 14),
                  if (dataset != null) ...[
                    const Text('Dataset Summary', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF5DA8FF))),
                    const SizedBox(height: 6),
                    Text('• File: ${dataset['filename']}'),
                    Text('• Rows: ${dataset['rows']}  • Columns: ${dataset['columns']}'),
                    const SizedBox(height: 14),
                  ],
                  if (counts != null) ...[
                    const Text('Workspace Summary', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF4CE0B3))),
                    const SizedBox(height: 6),
                    Text('• Uploaded Datasets: ${counts['datasets'] ?? 0}'),
                    Text('• Trained ML Models: ${counts['machine_learning_models'] ?? 0}'),
                    Text('• Prediction Runs: ${counts['prediction_results'] ?? 0}'),
                  ],
                  if (dataset == null && counts == null)
                    const Text('Report completed and ready.'),
                ],
              ),
            ),
          ),
          actions: [
            TextButton.icon(
              onPressed: () {
                Clipboard.setData(ClipboardData(text: plainText));
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Report summary copied to clipboard.')),
                );
              },
              icon: const Icon(Icons.copy, size: 16),
              label: const Text('Copy Summary'),
            ),
            FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          ],
        ),
      );
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 960),
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Visualizations & Reports', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text('Inspect model evaluation charts and queue background summary reports.', style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 13)),
            const SizedBox(height: 16),
            if (_models.isNotEmpty) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      DropdownButtonFormField<String>(
                        initialValue: _selectedModelId,
                        decoration: const InputDecoration(labelText: 'Model for Charts', border: OutlineInputBorder()),
                        items: [
                          for (final m in _models)
                            DropdownMenuItem(
                              value: (m as Map)['id'].toString(),
                              child: Text('${m['name'] ?? 'Model'} (${m['problem_type'] ?? ''})'),
                            ),
                        ],
                        onChanged: (v) { if (v != null) _loadModelCharts(v); },
                      ),
                      const SizedBox(height: 16),
                      const Text('Feature Importance', style: TextStyle(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 10),
                      SizedBox(
                        height: 180,
                        child: _importance.isEmpty
                            ? const Center(child: Text('Feature importance available for supervised models.', style: TextStyle(color: Colors.white54)))
                            : BarChart(
                                BarChartData(
                                  gridData: FlGridData(show: true, drawVerticalLine: false),
                                  borderData: FlBorderData(show: false),
                                  titlesData: FlTitlesData(
                                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                                    bottomTitles: AxisTitles(
                                      sideTitles: SideTitles(
                                        showTitles: true,
                                        getTitlesWidget: (val, _) {
                                          final i = val.toInt();
                                          if (i < 0 || i >= _importance.length) return const SizedBox.shrink();
                                          final feat = (_importance[i] as Map)['feature']?.toString() ?? '';
                                          return Text(feat.length > 8 ? '${feat.substring(0, 8)}…' : feat, style: const TextStyle(fontSize: 10));
                                        },
                                      ),
                                    ),
                                  ),
                                  barGroups: [
                                    for (var i = 0; i < _importance.length; i++)
                                      BarChartGroupData(
                                        x: i,
                                        barRods: [
                                          BarChartRodData(
                                            toY: (((_importance[i] as Map)['importance'] ?? 0) as num).toDouble(),
                                            color: const Color(0xFF4CE0B3),
                                            width: 22,
                                            borderRadius: const BorderRadius.vertical(top: Radius.circular(6)),
                                          ),
                                        ],
                                      ),
                                  ],
                                ),
                              ),
                      ),
                      if (_actualVsPred.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        const Text('Actual vs. Predicted', style: TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 10),
                        SizedBox(
                          height: 180,
                          child: ScatterChart(
                            ScatterChartData(
                              gridData: const FlGridData(show: true),
                              borderData: FlBorderData(show: false),
                              scatterSpots: [
                                for (final pt in _actualVsPred.take(80))
                                  ScatterSpot(
                                    (((pt as Map)['actual'] ?? 0) as num).toDouble(),
                                    ((pt['predicted'] ?? 0) as num).toDouble(),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ],
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _titleController,
                        decoration: const InputDecoration(
                          labelText: 'New report title',
                          hintText: 'e.g. Q4 Customer Churn Summary',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    FilledButton.icon(
                      onPressed: _creating ? null : _createReport,
                      icon: const Icon(Icons.add_chart),
                      label: Text(_creating ? 'Queuing...' : 'Queue Report'),
                    ),
                  ],
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5))),
            ],
            const SizedBox(height: 16),
            if (_loading)
              const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
            else if (_reports.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(28),
                  child: Column(
                    children: [
                      Icon(Icons.analytics_outlined, size: 40, color: Color(0xFFFFB86C)),
                      SizedBox(height: 10),
                      Text('No reports queued yet', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                      SizedBox(height: 4),
                      Text('Enter a title above and click Queue Report to generate your first report.', style: TextStyle(color: Colors.white60, fontSize: 13)),
                    ],
                  ),
                ),
              )
            else
              for (final r in _reports)
                Builder(builder: (context) {
                  final report = Map<String, dynamic>.from(r as Map);
                  final status = (report['status'] ?? 'queued').toString();
                  final isDone = status == 'completed';
                  return Card(
                    child: ListTile(
                      leading: Icon(
                        Icons.description_outlined,
                        color: isDone ? const Color(0xFF4CE0B3) : const Color(0xFFFFB86C),
                      ),
                      title: Text(report['title']?.toString() ?? 'Report', style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('Created: ${report['created_at']?.toString().split('T').first ?? '-'} • $status'),
                      trailing: isDone
                          ? FilledButton.tonalIcon(
                              onPressed: () => _downloadReport(report['id'].toString(), report['title']?.toString() ?? 'Report'),
                              icon: const Icon(Icons.download, size: 16),
                              label: const Text('Download'),
                            )
                          : Chip(label: Text(status)),
                    ),
                  );
                }),
          ],
        ),
      ),
    );
  }
}
