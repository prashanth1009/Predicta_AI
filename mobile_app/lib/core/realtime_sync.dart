import 'package:supabase_flutter/supabase_flutter.dart';

/// Subscribes to Supabase Realtime changes on a table so Flutter stays
/// synchronized with the React web app and background report worker.
RealtimeChannel subscribeToTable({
  required String channelName,
  required String table,
  required void Function() onChange,
}) {
  final channel = Supabase.instance.client.channel(channelName);
  channel
      .onPostgresChanges(
        event: PostgresChangeEvent.all,
        schema: 'public',
        table: table,
        callback: (_) => onChange(),
      )
      .subscribe();
  return channel;
}
