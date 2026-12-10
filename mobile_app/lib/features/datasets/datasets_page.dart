import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/realtime_sync.dart';

class DatasetsPage extends StatefulWidget {
  const DatasetsPage({super.key});

  @override
  State<DatasetsPage> createState() => _DatasetsPageState();
}

class _DatasetsPageState extends State<DatasetsPage> {
  final _api = PredictaApiClient();
  List<dynamic> _items = [];
  bool _loading = true;
  bool _uploading = false;
  String? _statusMessage;
  RealtimeChannel? _channel;

  @override
  void initState() {
    super.initState();
    _load();
    _channel = subscribeToTable(channelName: 'datasets-sync', table: 'datasets', onChange: _load);
  }

  @override
  void dispose() {
    if (_channel != null) Supabase.instance.client.removeChannel(_channel!);
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final items = await _api.listDatasets();
      if (mounted) setState(() { _items = items; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _statusMessage = e.toString(); _loading = false; });
    }
  }

  Future<void> _pickAndUploadCsv() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['csv'],
      withData: true,
    );
    if (result == null || result.files.isEmpty) return;
    final file = result.files.first;
    final bytes = file.bytes;
    if (bytes == null || bytes.isEmpty) {
      setState(() => _statusMessage = 'Selected CSV file is empty.');
      return;
    }
    if (bytes.length > AppConfig.maxUploadSizeMb * 1024 * 1024) {
      setState(() => _statusMessage = 'File exceeds ${AppConfig.maxUploadSizeMb} MB limit.');
      return;
    }

    setState(() { _uploading = true; _statusMessage = null; });
    try {
      await _api.uploadDatasetBytes(file.name, bytes);
      await _load();
      if (mounted) setState(() => _statusMessage = 'Uploaded ${file.name} and synced.');
    } catch (e) {
      if (mounted) setState(() => _statusMessage = e.toString());
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Datasets', style: Theme.of(context).textTheme.headlineSmall),
              FilledButton.icon(
                onPressed: _uploading ? null : _pickAndUploadCsv,
                icon: const Icon(Icons.upload_file),
                label: Text(_uploading ? 'Uploading...' : 'Upload CSV'),
              ),
            ],
          ),
        ),
        if (_statusMessage != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(_statusMessage!, style: const TextStyle(fontSize: 13)),
          ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _items.length,
                    itemBuilder: (context, i) {
                      final ds = Map<String, dynamic>.from(_items[i] as Map);
                      return ListTile(
                        leading: const Icon(Icons.table_chart_outlined),
                        title: Text(ds['filename']?.toString() ?? 'Dataset'),
                        subtitle: Text('Rows: ${ds['row_count'] ?? '-'} • Cols: ${ds['column_count'] ?? '-'}'),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete_outline, color: Colors.redAccent),
                          onPressed: () async {
                            await _api.deleteDataset(ds['id'].toString());
                            await _load();
                          },
                        ),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }
}
