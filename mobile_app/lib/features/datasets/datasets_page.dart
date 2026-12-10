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
    final files = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['csv'],
    );
    if (files.isEmpty) return;
    final file = files.first;
    final bytes = await file.xFile.readAsBytes();
    if (bytes.isEmpty) {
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
    return RefreshIndicator(
      onRefresh: _load,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 880),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Datasets', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                      Text('UTF-8 CSV datasets synced with Web', style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 13)),
                    ],
                  ),
                  FilledButton.icon(
                    onPressed: _uploading ? null : _pickAndUploadCsv,
                    icon: const Icon(Icons.upload_file),
                    label: Text(_uploading ? 'Uploading...' : 'Upload CSV'),
                  ),
                ],
              ),
              if (_statusMessage != null) ...[
                const SizedBox(height: 10),
                Text(_statusMessage!, style: const TextStyle(color: Color(0xFF4CE0B3), fontSize: 13)),
              ],
              const SizedBox(height: 16),
              if (_loading)
                const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
              else if (_items.isEmpty)
                const Card(
                  child: Padding(
                    padding: EdgeInsets.all(28),
                    child: Column(
                      children: [
                        Icon(Icons.storage_outlined, size: 40, color: Color(0xFF5DA8FF)),
                        SizedBox(height: 10),
                        Text('No datasets uploaded yet', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                        SizedBox(height: 4),
                        Text('Upload a .csv file to start cleaning data and training models.', style: TextStyle(color: Colors.white60, fontSize: 13)),
                      ],
                    ),
                  ),
                )
              else
                for (final item in _items)
                  Builder(builder: (context) {
                    final ds = Map<String, dynamic>.from(item as Map);
                    return Card(
                      child: ListTile(
                        leading: const Icon(Icons.table_chart_outlined, color: Color(0xFF5DA8FF)),
                        title: Text(ds['filename']?.toString() ?? 'Dataset', style: const TextStyle(fontWeight: FontWeight.w600)),
                        subtitle: Text('Rows: ${ds['row_count'] ?? '-'} • Columns: ${ds['column_count'] ?? '-'}'),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete_outline, color: Color(0xFFF87171)),
                          onPressed: () async {
                            await _api.deleteDataset(ds['id'].toString());
                            await _load();
                          },
                        ),
                      ),
                    );
                  }),
            ],
          ),
        ),
      ),
    );
  }
}
