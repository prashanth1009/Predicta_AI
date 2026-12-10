import 'package:flutter/material.dart';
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
  List<dynamic> _models = [];
  bool _loading = true;
  RealtimeChannel? _channel;

  @override
  void initState() {
    super.initState();
    _load();
    _channel = subscribeToTable(channelName: 'models-sync', table: 'ml_models', onChange: _load);
  }

  @override
  void dispose() {
    if (_channel != null) Supabase.instance.client.removeChannel(_channel!);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final items = await _api.listModels();
      if (mounted) setState(() { _models = items; _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _models.length,
        itemBuilder: (context, i) {
          final m = Map<String, dynamic>.from(_models[i] as Map);
          return Card(
            child: ListTile(
              leading: const Icon(Icons.psychology, color: Colors.indigo),
              title: Text(m['name']?.toString() ?? 'Model'),
              subtitle: Text('${m['problem_type'] ?? ''} • ${m['algorithm'] ?? ''}'),
            ),
          );
        },
      ),
    );
  }
}
