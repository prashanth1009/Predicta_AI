import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  final _api = PredictaApiClient();
  final _nameController = TextEditingController();
  String _email = '';
  String _role = 'user';
  String? _feedback;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = await _api.fetchProfileMe();
      if (mounted) {
        setState(() {
          _email = p['email']?.toString() ?? '';
          _role = p['role']?.toString() ?? 'user';
          _nameController.text = p['full_name']?.toString() ?? '';
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() { _feedback = e.toString(); _loading = false; });
    }
  }

  Future<void> _save() async {
    try {
      await _api.updateProfileMe(fullName: _nameController.text);
      setState(() => _feedback = 'Profile updated.');
    } catch (e) {
      setState(() => _feedback = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Profile & Settings', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 12),
        ListTile(title: const Text('Email'), subtitle: Text(_email)),
        ListTile(title: const Text('Role'), subtitle: Text(_role)),
        const SizedBox(height: 12),
        TextField(
          controller: _nameController,
          decoration: const InputDecoration(labelText: 'Full name', border: OutlineInputBorder()),
        ),
        const SizedBox(height: 12),
        FilledButton(onPressed: _save, child: const Text('Save changes')),
        if (_feedback != null) ...[
          const SizedBox(height: 12),
          Text(_feedback!),
        ],
      ],
    );
  }
}
