import 'package:flutter/material.dart';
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
  bool _loading = true;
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
      final items = await _api.listReports();
      if (mounted) setState(() { _reports = items; _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createReport() async {
    final title = _titleController.text.trim();
    if (title.isEmpty) return;
    await _api.createReport(title);
    _titleController.clear();
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _titleController,
                  decoration: const InputDecoration(labelText: 'New report title', border: OutlineInputBorder()),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(onPressed: _createReport, child: const Text('Queue')),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _reports.length,
                    itemBuilder: (context, i) {
                      final r = Map<String, dynamic>.from(_reports[i] as Map);
                      return ListTile(
                        leading: const Icon(Icons.description_outlined),
                        title: Text(r['title']?.toString() ?? 'Report'),
                        subtitle: Text('Status: ${r['status'] ?? 'queued'}'),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }
}
