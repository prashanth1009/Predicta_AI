import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/api_client.dart';
import '../../core/realtime_sync.dart';

class DashboardPage extends StatefulWidget {
  const DashboardPage({super.key});

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  final _api = PredictaApiClient();
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;
  final List<RealtimeChannel> _channels = [];

  @override
  void initState() {
    super.initState();
    _load();
    for (final table in ['datasets', 'machine_learning_models', 'prediction_results', 'reports']) {
      _channels.add(subscribeToTable(
        channelName: 'dash-$table',
        table: table,
        onChange: _load,
      ));
    }
  }

  @override
  void dispose() {
    for (final ch in _channels) {
      Supabase.instance.client.removeChannel(ch);
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await _api.fetchDashboard();
      if (mounted) setState(() { _data = res; _loading = false; _error = null; });
    } catch (e) {
      if (mounted) setState(() { _error = e.toString(); _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final metrics = [
      ('Datasets', _data?['datasets'] ?? 0, Icons.storage_rounded, const Color(0xFF5DA8FF)),
      ('Trained Models', _data?['trained_models'] ?? 0, Icons.psychology_rounded, const Color(0xFF4CE0B3)),
      ('Predictions', _data?['predictions'] ?? 0, Icons.auto_awesome_rounded, const Color(0xFF9D8CFF)),
      ('Reports', _data?['reports'] ?? 0, Icons.analytics_rounded, const Color(0xFFFFB86C)),
    ];
    final recentDatasets = List<dynamic>.from(_data?['recent_datasets'] ?? []);
    final recentModels = List<dynamic>.from(_data?['recent_models'] ?? []);

    final actions = [
      ('Upload CSV Dataset', 'Validate and store UTF-8 CSV data', Icons.upload_file_rounded, '/datasets'),
      ('Train ML Model', 'Regression, classification & clustering', Icons.model_training_rounded, '/models'),
      ('Run Predictions', 'Single or batch inference', Icons.bolt_rounded, '/predictions'),
      ('View Reports', 'Charts & analytics reports', Icons.description_rounded, '/reports'),
    ];

    return RefreshIndicator(
      onRefresh: _load,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1120),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final isWide = constraints.maxWidth >= 820;
              final cols = isWide ? 4 : 2;
              return ListView(
                padding: const EdgeInsets.all(20),
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Workspace Overview',
                            style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Synced live with Predicta AI Web & FastAPI',
                            style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 13),
                          ),
                        ],
                      ),
                      FilledButton.tonalIcon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh, size: 18),
                        label: const Text('Refresh'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  if (_loading) const LinearProgressIndicator(),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Card(
                      color: const Color(0xFF2B1418),
                      child: ListTile(
                        leading: const Icon(Icons.warning_amber_rounded, color: Color(0xFFF87171)),
                        title: const Text('API Sync Issue', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFFFCA5A5))),
                        subtitle: Text(_error!, maxLines: 2, overflow: TextOverflow.ellipsis),
                        trailing: TextButton(onPressed: _load, child: const Text('Retry')),
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: metrics.length,
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: cols,
                      mainAxisExtent: 128,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                    ),
                    itemBuilder: (context, idx) {
                      final (label, val, icon, color) = metrics[idx];
                      return Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Container(
                                padding: const EdgeInsets.all(7),
                                decoration: BoxDecoration(
                                  color: color.withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Icon(icon, color: color, size: 20),
                              ),
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text('$val', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                                  Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: 0.65), fontSize: 12)),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                  if (recentDatasets.isNotEmpty || recentModels.isNotEmpty) ...[
                    const SizedBox(height: 22),
                    if (isWide)
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: _DatasetVolumeChartCard(datasets: recentDatasets)),
                          const SizedBox(width: 12),
                          Expanded(child: _ModelsPieChartCard(models: recentModels)),
                        ],
                      )
                    else ...[
                      _DatasetVolumeChartCard(datasets: recentDatasets),
                      const SizedBox(height: 12),
                      _ModelsPieChartCard(models: recentModels),
                    ],
                  ],
                  const SizedBox(height: 24),
                  Text('Quick Actions', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 12),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: actions.length,
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: constraints.maxWidth >= 700 ? 2 : 1,
                      mainAxisExtent: 76,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                    ),
                    itemBuilder: (context, idx) {
                      final (title, subtitle, icon, route) = actions[idx];
                      return Card(
                        child: InkWell(
                          borderRadius: BorderRadius.circular(14),
                          onTap: () => context.go(route),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                            child: Row(
                              children: [
                                Icon(icon, color: const Color(0xFF5DA8FF), size: 24),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                                      Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12)),
                                    ],
                                  ),
                                ),
                                Icon(Icons.chevron_right, color: Colors.white.withValues(alpha: 0.4)),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _DatasetVolumeChartCard extends StatelessWidget {
  const _DatasetVolumeChartCard({required this.datasets});
  final List<dynamic> datasets;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Recent dataset volume (rows)', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            const SizedBox(height: 16),
            SizedBox(
              height: 200,
              child: datasets.isEmpty
                  ? const Center(child: Text('No datasets yet', style: TextStyle(color: Colors.white54)))
                  : BarChart(
                      BarChartData(
                        gridData: FlGridData(show: true, drawVerticalLine: false),
                        borderData: FlBorderData(show: false),
                        titlesData: FlTitlesData(
                          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          bottomTitles: AxisTitles(
                            sideTitles: SideTitles(
                              showTitles: true,
                              getTitlesWidget: (val, _) {
                                final i = val.toInt();
                                if (i < 0 || i >= datasets.length) return const SizedBox.shrink();
                                final name = (datasets[i] as Map)['filename']?.toString() ?? '';
                                return Padding(
                                  padding: const EdgeInsets.only(top: 6),
                                  child: Text(
                                    name.length > 10 ? '${name.substring(0, 10)}…' : name,
                                    style: const TextStyle(fontSize: 10, color: Colors.white70),
                                  ),
                                );
                              },
                            ),
                          ),
                        ),
                        barGroups: [
                          for (var i = 0; i < datasets.length; i++)
                            BarChartGroupData(
                              x: i,
                              barRods: [
                                BarChartRodData(
                                  toY: (((datasets[i] as Map)['row_count'] ?? 0) as num).toDouble(),
                                  color: const Color(0xFF5DA8FF),
                                  width: 26,
                                  borderRadius: const BorderRadius.vertical(top: Radius.circular(6)),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ModelsPieChartCard extends StatelessWidget {
  const _ModelsPieChartCard({required this.models});
  final List<dynamic> models;

  @override
  Widget build(BuildContext context) {
    final counts = <String, int>{};
    for (final m in models) {
      final t = ((m as Map)['problem_type'] ?? 'other').toString();
      counts[t] = (counts[t] ?? 0) + 1;
    }
    const palette = [Color(0xFF5DA8FF), Color(0xFF4CE0B3), Color(0xFF9D8CFF), Color(0xFFFFB86C)];
    final entries = counts.entries.toList();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Recent models by problem type', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            const SizedBox(height: 16),
            SizedBox(
              height: 200,
              child: entries.isEmpty
                  ? const Center(child: Text('No trained models yet', style: TextStyle(color: Colors.white54)))
                  : Row(
                      children: [
                        Expanded(
                          child: PieChart(
                            PieChartData(
                              centerSpaceRadius: 42,
                              sectionsSpace: 3,
                              sections: [
                                for (var i = 0; i < entries.length; i++)
                                  PieChartSectionData(
                                    value: entries[i].value.toDouble(),
                                    title: '${entries[i].value}',
                                    color: palette[i % palette.length],
                                    radius: 36,
                                    titleStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.black),
                                  ),
                              ],
                            ),
                          ),
                        ),
                        Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            for (var i = 0; i < entries.length; i++)
                              Padding(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                child: Row(
                                  children: [
                                    Container(width: 10, height: 10, decoration: BoxDecoration(color: palette[i % palette.length], shape: BoxShape.circle)),
                                    const SizedBox(width: 6),
                                    Text('${entries[i].key} (${entries[i].value})', style: const TextStyle(fontSize: 12)),
                                  ],
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
