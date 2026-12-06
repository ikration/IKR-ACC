import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, Text, View } from 'react-native';
import { C } from '@/lib/theme';
import { Button, Input, s } from './ui';

/** Asks for a reason (to reject or void an entry); Android has no text prompt dialog. */
export function ReasonModal({ visible, title, action, danger, onCancel, onSubmit }: {
  visible: boolean; title: string; action: string; danger?: boolean; onCancel: () => void; onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = reason.trim().length >= 3;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(16,24,40,0.45)' }}>
        <Pressable style={{ position: 'absolute', inset: 0 } as any} onPress={onCancel} />
        <View style={[s.card, { padding: 20 }]}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink, marginBottom: 12 }}>{title}</Text>
          <Input value={reason} onChangeText={setReason} placeholder="Reason (required)" multiline autoFocus />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, justifyContent: 'flex-end' }}>
            <Button title="Cancel" kind="secondary" onPress={onCancel} />
            <Button title={action} kind={danger ? 'danger' : 'primary'} disabled={!ok} busy={busy}
              onPress={async () => { setBusy(true); try { await onSubmit(reason.trim()); setReason(''); } finally { setBusy(false); } }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
