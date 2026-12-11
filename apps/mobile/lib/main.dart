import 'package:flutter/material.dart';

void main() {
  runApp(const NadAuditXApp());
}

class NadAuditXApp extends StatelessWidget {
  const NadAuditXApp({super.key});

  @override
  Widget build(BuildContext context) {
    const navy = Color(0xFF0B1730);
    const blue = Color(0xFF246BFD);

    return MaterialApp(
      title: 'NAD AuditX',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: blue),
        scaffoldBackgroundColor: const Color(0xFFF5F7FB),
        useMaterial3: true,
      ),
      home: Scaffold(
        appBar: AppBar(
          backgroundColor: navy,
          foregroundColor: Colors.white,
          title: const Text('NAD AuditX'),
        ),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(
                          Icons.fact_check_outlined,
                          color: blue,
                          size: 36,
                        ),
                        const SizedBox(height: 20),
                        Text(
                          'Audit work, wherever you are',
                          style: Theme.of(context).textTheme.headlineSmall,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'The mobile client foundation is ready for the shared '
                          'sign-in and API integration.',
                          style: Theme.of(context).textTheme.bodyLarge,
                        ),
                        const SizedBox(height: 20),
                        const _FoundationStatus(
                          icon: Icons.devices_outlined,
                          label: 'Flutter client foundation',
                          state: 'Ready',
                        ),
                        const SizedBox(height: 12),
                        const _FoundationStatus(
                          icon: Icons.lock_outline,
                          label: 'Shared authentication and audit API',
                          state: 'Next integration step',
                        ),
                      ],
                    ),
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

class _FoundationStatus extends StatelessWidget {
  const _FoundationStatus({
    required this.icon,
    required this.label,
    required this.state,
  });

  final IconData icon;
  final String label;
  final String state;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 20),
        const SizedBox(width: 10),
        Expanded(child: Text(label)),
        const SizedBox(width: 8),
        Text(state, style: Theme.of(context).textTheme.labelSmall),
      ],
    );
  }
}
