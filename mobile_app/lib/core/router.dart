import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../features/admin/admin_page.dart';
import '../features/auth/auth_page.dart';
import '../features/dashboard/dashboard_page.dart';
import '../features/datasets/datasets_page.dart';
import '../features/models/models_page.dart';
import '../features/predictions/predictions_page.dart';
import '../features/profile/profile_page.dart';
import '../features/reports/reports_page.dart';
import '../features/shell/app_shell.dart';

GoRouter buildAppRouter() {
  return GoRouter(
    initialLocation: '/dashboard',
    redirect: (BuildContext context, GoRouterState state) {
      final session = Supabase.instance.client.auth.currentSession;
      final onAuth = state.matchedLocation == '/auth';
      if (session == null && !onAuth) return '/auth';
      if (session != null && onAuth) return '/dashboard';
      return null;
    },
    routes: [
      GoRoute(
        path: '/auth',
        builder: (context, state) => const AuthPage(),
      ),
      ShellRoute(
        builder: (context, state, child) => AppShell(child: child),
        routes: [
          GoRoute(path: '/dashboard', builder: (_, __) => const DashboardPage()),
          GoRoute(path: '/datasets', builder: (_, __) => const DatasetsPage()),
          GoRoute(path: '/models', builder: (_, __) => const ModelsPage()),
          GoRoute(path: '/predictions', builder: (_, __) => const PredictionsPage()),
          GoRoute(path: '/reports', builder: (_, __) => const ReportsPage()),
          GoRoute(path: '/profile', builder: (_, __) => const ProfilePage()),
          GoRoute(path: '/admin', builder: (_, __) => const AdminPage()),
        ],
      ),
    ],
  );
}
