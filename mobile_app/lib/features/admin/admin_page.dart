import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class AdminPage extends StatefulWidget {
  const AdminPage({super.key});

  @override
  State<AdminPage> createState() => _AdminPageState();
}

class _AdminPageState extends State<AdminPage> {
  final _api = PredictaApiClient();
  List<dynamic> _users = [];
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final items = await _api.listAdminUsers();
      if (mounted) setState(() { _users = items; _error = null; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return Center(child: Text(_error!, style: const TextStyle(color: Color(0xFFFCA5A5))));

    return RefreshIndicator(
      onRefresh: _load,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 920),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Administration', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                  IconButton(onPressed: _load, icon: const Icon(Icons.refresh)),
                ],
              ),
              const SizedBox(height: 12),
              for (final item in _users)
                Builder(builder: (context) {
                  final u = Map<String, dynamic>.from(item as Map);
                  return Card(
                    child: ListTile(
                      leading: const Icon(Icons.person_outline, color: Color(0xFF4CE0B3)),
                      title: Text(u['email']?.toString() ?? u['id'].toString(), style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(u['full_name']?.toString() ?? 'No display name'),
                      trailing: Chip(label: Text('${u['role'] ?? 'user'} • ${u['status'] ?? 'active'}')),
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
