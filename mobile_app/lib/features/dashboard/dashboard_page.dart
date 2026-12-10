import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';
import '../../core/realtime_sync.dart';

class DashboardPage extends StatefulWidget {
  const DashboardPage({super.key});

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  final _api = PredictaApiClient();
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;
  final List<RealtimeChannel> _channels = [];

  @override
  void initState() {
    super.initState();
    _load();
    for (final table in ['datasets', 'ml_models', 'reports']) {
      _channels.add(subscribeToTable(
        channelName: 'dash-$table',
        table: table,
        onChange: _load,
      ));
    }
  }

  @override
  void dispose() {
    for (final ch in _channels) {
      Supabase.instance.client.removeChannel(ch);
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await _api.fetchDashboard();
      if (mounted) setState(() { _data = res; _loading = false; _error = null; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final counts = Map<String, dynamic>.from(_data?['counts'] ?? {});
    final metrics = [
      ('Datasets', counts['datasets'] ?? 0, Icons.storage_rounded, Colors.indigo),
      ('Models', counts['models'] ?? 0, Icons.psychology_rounded, Colors.teal),
      ('Predictions', counts['predictions'] ?? 0, Icons.auto_awesome_rounded, Colors.deepPurple),
      ('Reports', counts['reports'] ?? 0, Icons.analytics_rounded, Colors.orange),
    ];

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Workspace Overview', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
              IconButton(onPressed: _load, icon: const Icon(Icons.refresh), tooltip: 'Refresh'),
            ],
          ),
          if (_loading) const LinearProgressIndicator(),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Card(
              color: Colors.red.shade50,
              child: ListTile(
                leading: const Icon(Icons.warning_amber_rounded, color: Colors.red),
                title: const Text('API Sync Issue', style: TextStyle(fontWeight: FontWeight.bold)),
                subtitle: Text(_error!, maxLines: 3, overflow: TextOverflow.ellipsis),
                trailing: TextButton(onPressed: _load, child: const Text('Retry')),
              ),
            ),
          ],
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            childAspectRatio: 1.55,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            children: [
              for (final (label, val, icon, color) in metrics)
                Card(
                  elevation: 1,
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(icon, color: color, size: 26),
                        const SizedBox(height: 6),
                        Text('$val', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
                        Text(label, style: const TextStyle(color: Colors.black54)),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
