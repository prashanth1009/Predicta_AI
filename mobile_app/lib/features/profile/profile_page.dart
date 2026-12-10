import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';

class ProfilePage extends StatefulWidget {
  const ProfilePage({super.key});

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  final _api = PredictaApiClient();
  final _nameController = TextEditingController();
  final _avatarController = TextEditingController();
  String _email = '';
  String _role = 'user';
  String _status = 'active';
  String? _feedback;
  bool _isError = false;
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _email = Supabase.instance.client.auth.currentUser?.email ?? '';
    _load();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _avatarController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final p = await _api.fetchProfileMe();
      if (mounted) {
        setState(() {
          _email = (p['email']?.toString().isNotEmpty ?? false)
              ? p['email'].toString()
              : (Supabase.instance.client.auth.currentUser?.email ?? '');
          _role = p['role']?.toString() ?? 'user';
          _status = p['status']?.toString() ?? 'active';
          _nameController.text = p['full_name']?.toString() ?? '';
          _avatarController.text = p['avatar_url']?.toString() ?? '';
          _feedback = null;
          _isError = false;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _email = Supabase.instance.client.auth.currentUser?.email ?? _email;
          _feedback = e.toString();
          _isError = true;
          _loading = false;
        });
      }
    }
  }

  Future<void> _save() async {
    setState(() { _saving = true; _feedback = null; });
    try {
      await _api.updateProfileMe(
        fullName: _nameController.text,
        avatarUrl: _avatarController.text,
      );
      if (mounted) {
        setState(() {
          _feedback = 'Profile updated and synced.';
          _isError = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _feedback = e.toString();
          _isError = true;
        });
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(
      onRefresh: _load,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Profile & Settings', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                  IconButton(onPressed: _load, icon: const Icon(Icons.refresh), tooltip: 'Reload profile'),
                ],
              ),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.email_outlined, color: Color(0xFF5DA8FF)),
                        title: const Text('Email'),
                        subtitle: Text(_email.isEmpty ? 'Not available' : _email),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.verified_user_outlined, color: Color(0xFF4CE0B3)),
                        title: const Text('Role'),
                        subtitle: Text(_role),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.shield_outlined, color: Color(0xFF9D8CFF)),
                        title: const Text('Account Status'),
                        subtitle: Text(_status),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _nameController,
                decoration: const InputDecoration(labelText: 'Full name', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _avatarController,
                decoration: const InputDecoration(labelText: 'Avatar URL (HTTPS)', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _saving ? null : _save,
                child: Text(_saving ? 'Saving...' : 'Save changes'),
              ),
              if (_feedback != null) ...[
                const SizedBox(height: 12),
                Text(
                  _feedback!,
                  style: TextStyle(color: _isError ? const Color(0xFFFCA5A5) : const Color(0xFF4CE0B3)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
