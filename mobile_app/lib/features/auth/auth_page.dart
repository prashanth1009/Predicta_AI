import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/config.dart';

enum _AuthMode { signIn, signUp, forgot }

class AuthPage extends StatefulWidget {
  const AuthPage({super.key});

  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();

  _AuthMode _mode = _AuthMode.signIn;
  bool _busy = false;
  String? _feedback;
  bool _isError = false;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (!AppConfig.isSupabaseConfigured) {
      setState(() {
        _isError = true;
        _feedback = 'Configure SUPABASE_URL and SUPABASE_ANON_KEY in mobile_app/.env.';
      });
      return;
    }

    setState(() {
      _busy = true;
      _feedback = null;
    });

    final auth = Supabase.instance.client.auth;
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    try {
      if (_mode == _AuthMode.signIn) {
        await auth.signInWithPassword(email: email, password: password);
        if (mounted) context.go('/dashboard');
      } else if (_mode == _AuthMode.signUp) {
        final res = await auth.signUp(email: email, password: password);
        if (res.session != null && mounted) {
          context.go('/dashboard');
        } else {
          setState(() {
            _isError = false;
            _feedback = 'Account created. Check your inbox for verification before signing in.';
          });
        }
      } else {
        await auth.resetPasswordForEmail(email);
        setState(() {
          _isError = false;
          _feedback = 'If an account exists for that email, a reset link has been sent.';
        });
      }
    } on AuthException catch (e) {
      setState(() {
        _isError = true;
        _feedback = e.message;
      });
    } catch (e) {
      setState(() {
        _isError = true;
        _feedback = e.toString();
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Card(
              elevation: 2,
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Row(
                        children: [
                          Icon(Icons.bar_chart_rounded, size: 28, color: Colors.indigo),
                          SizedBox(width: 8),
                          Text('Predicta AI', style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
                        ],
                      ),
                      const SizedBox(height: 16),
                      SegmentedButton<_AuthMode>(
                        segments: const [
                          ButtonSegment(value: _AuthMode.signIn, label: Text('Sign in')),
                          ButtonSegment(value: _AuthMode.signUp, label: Text('Sign up')),
                          ButtonSegment(value: _AuthMode.forgot, label: Text('Reset')),
                        ],
                        selected: {_mode},
                        onSelectionChanged: (s) => setState(() {
                          _mode = s.first;
                          _feedback = null;
                        }),
                      ),
                      const SizedBox(height: 16),
                      TextFormField(
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(labelText: 'Email address', border: OutlineInputBorder()),
                        validator: (v) => (v == null || !v.contains('@')) ? 'Enter a valid email' : null,
                      ),
                      if (_mode != _AuthMode.forgot) ...[
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _passwordController,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'Password', border: OutlineInputBorder()),
                          validator: (v) => (v == null || v.length < 8) ? 'Minimum 8 characters' : null,
                        ),
                      ],
                      if (_mode == _AuthMode.signUp) ...[
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _confirmController,
                          obscureText: true,
                          decoration: const InputDecoration(labelText: 'Confirm password', border: OutlineInputBorder()),
                          validator: (v) => v != _passwordController.text ? 'Passwords do not match' : null,
                        ),
                      ],
                      if (_feedback != null) ...[
                        const SizedBox(height: 12),
                        Text(
                          _feedback!,
                          style: TextStyle(color: _isError ? Colors.red : Colors.green, fontSize: 13),
                        ),
                      ],
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: _busy ? null : _submit,
                        child: Text(_busy
                            ? 'Please wait...'
                            : _mode == _AuthMode.signIn
                                ? 'Sign in'
                                : _mode == _AuthMode.signUp
                                    ? 'Create account'
                                    : 'Send reset link'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
