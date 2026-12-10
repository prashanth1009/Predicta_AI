import 'dart:async';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key, required this.child});
  final Widget child;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  final _api = PredictaApiClient();
  String _healthLabel = 'Checking API...';
  String _role = 'user';
  String _email = '';
  bool _isAdmin = false;
  bool _isSuspended = false;
  StreamSubscription<AuthState>? _authSub;

  static const _navItems = [
    ('/dashboard', Icons.dashboard_outlined, 'Dashboard'),
    ('/datasets', Icons.storage_outlined, 'Datasets'),
    ('/models', Icons.psychology_outlined, 'ML Workspace'),
    ('/predictions', Icons.auto_awesome_outlined, 'Predictions'),
    ('/reports', Icons.analytics_outlined, 'Reports'),
    ('/profile', Icons.person_outline, 'Profile'),
  ];

  @override
  void initState() {
    super.initState();
    _email = Supabase.instance.client.auth.currentUser?.email ?? '';
    _syncStatus();
    _authSub = Supabase.instance.client.auth.onAuthStateChange.listen((_) {
      if (mounted) _syncStatus();
    });
  }

  @override
  void dispose() {
    _authSub?.cancel();
    super.dispose();
  }

  Future<void> _syncStatus() async {
    try {
      final h = await _api.fetchHealth();
      if (mounted) {
        setState(() => _healthLabel = h['status'] == 'ok' ? 'API Online' : 'API Degraded');
      }
    } catch (_) {
      if (mounted) setState(() => _healthLabel = 'API Unreachable');
    }

    try {
      final profile = await _api.fetchProfileMe();
      final role = (profile['role'] ?? 'user').toString();
      if (mounted) {
        setState(() {
          _role = role;
          _email = profile['email']?.toString() ?? Supabase.instance.client.auth.currentUser?.email ?? '';
          _isAdmin = role == 'admin' || role == 'main_admin';
          _isSuspended = profile['status'] == 'suspended';
        });
      }
    } on ApiException catch (e) {
      if (e.isSuspended && mounted) setState(() => _isSuspended = true);
    } catch (_) {}
  }

  Future<void> _signOut() async {
    await Supabase.instance.client.auth.signOut();
    if (mounted) context.go('/auth');
  }

  @override
  Widget build(BuildContext context) {
    if (_isSuspended) {
      return Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.block, size: 48, color: Colors.red),
                const SizedBox(height: 12),
                const Text('Account Suspended', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                const Text('Your account has been suspended by an administrator.'),
                const SizedBox(height: 16),
                FilledButton(onPressed: _signOut, child: const Text('Sign out')),
              ],
            ),
          ),
        ),
      );
    }

    final location = GoRouterState.of(context).matchedLocation;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Predicta AI'),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Center(child: Chip(label: Text(_healthLabel, style: const TextStyle(fontSize: 12)))),
          ),
          IconButton(
            onPressed: () => context.go('/profile'),
            icon: const Icon(Icons.person_outline),
            tooltip: 'Profile',
          ),
          IconButton(onPressed: _signOut, icon: const Icon(Icons.logout), tooltip: 'Sign out'),
        ],
      ),
      drawer: Drawer(
        child: ListView(
          children: [
            DrawerHeader(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  const Text('Predicta AI', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 6),
                  Text(_email.isEmpty ? 'Signed in' : _email, style: const TextStyle(fontSize: 13)),
                  const SizedBox(height: 4),
                  Chip(label: Text('Role: $_role', style: const TextStyle(fontSize: 11))),
                ],
              ),
            ),
            for (final (path, icon, label) in _navItems)
              ListTile(
                leading: Icon(icon),
                title: Text(label),
                selected: location == path,
                onTap: () {
                  Navigator.pop(context);
                  context.go(path);
                },
              ),
            if (_isAdmin)
              ListTile(
                leading: const Icon(Icons.admin_panel_settings_outlined, color: Color(0xFF4CE0B3)),
                title: const Text('Administration'),
                selected: location == '/admin',
                onTap: () {
                  Navigator.pop(context);
                  context.go('/admin');
                },
              ),
          ],
        ),
      ),
      body: widget.child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: _navItems.indexWhere((item) => item.$1 == location).clamp(0, 4),
        onDestinationSelected: (idx) {
          final routes = ['/dashboard', '/datasets', '/models', '/predictions', '/reports'];
          context.go(routes[idx]);
        },
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.storage_outlined), label: 'Datasets'),
          NavigationDestination(icon: Icon(Icons.psychology_outlined), label: 'Models'),
          NavigationDestination(icon: Icon(Icons.auto_awesome_outlined), label: 'Predict'),
          NavigationDestination(icon: Icon(Icons.analytics_outlined), label: 'Reports'),
        ],
      ),
    );
  }
}
