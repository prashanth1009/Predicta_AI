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
    try {
      final items = await _api.listAdminUsers();
      if (mounted) setState(() { _users = items; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) return Center(child: Text(_error!));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _users.length,
        itemBuilder: (context, i) {
          final u = Map<String, dynamic>.from(_users[i] as Map);
          return ListTile(
            leading: const Icon(Icons.person),
            title: Text(u['email']?.toString() ?? u['id'].toString()),
            subtitle: Text('Role: ${u['role'] ?? 'user'} • Status: ${u['status'] ?? 'active'}'),
          );
        },
      ),
    );
  }
}
