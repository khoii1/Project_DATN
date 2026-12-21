import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { smartAgriApi } from '../services/api';
import { StatusBadge } from './CommonUI';

interface Props {
  zoneId?: string | null;
  zoneName?: string;
}

type AnalysisResult = Awaited<ReturnType<typeof smartAgriApi.analyzeZoneAi>>;
type ChatItem = { role: 'user' | 'assistant'; content: string };

const QUICK_QUESTIONS = [
  'Hôm nay có cần tưới thêm không?',
  'Môi trường có hợp với cây trồng không?',
];

export function AiAdvisorCard({ zoneId, zoneName }: Props) {
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  useEffect(() => {
    let active = true;
    setAnalysis(null);
    setAnalysisError('');
    setMessages([]);
    setChatError('');
    setQuestion('');
    if (!zoneId) return;
    smartAgriApi
      .getAiChatHistory(zoneId)
      .then((res) => {
        if (active) {
          setMessages(res.items.map((item) => ({ role: item.role, content: item.content })));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [zoneId]);

  if (!zoneId) return null;

  const handleAnalyze = async () => {
    if (analyzing) return;
    setAnalyzing(true);
    setAnalysisError('');
    try {
      const res = await smartAgriApi.analyzeZoneAi(zoneId);
      setAnalysis(res);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Không thể phân tích bằng AI lúc này.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const askQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatLoading) return;
    const nextHistory: ChatItem[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextHistory);
    setQuestion('');
    setChatLoading(true);
    setChatError('');
    try {
      const res = await smartAgriApi.chatZoneAi(zoneId, trimmed, messages);
      setMessages([...nextHistory, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Trợ lý AI tạm thời chưa phản hồi được.'
      );
    } finally {
      setChatLoading(false);
    }
  };

  const statusColor =
    analysis?.status === 'CRITICAL'
      ? '#DC2626'
      : analysis?.status === 'WARNING'
        ? '#D97706'
        : '#16A34A';
  const statusText =
    analysis?.status === 'CRITICAL'
      ? 'Nguy cơ cao'
      : analysis?.status === 'WARNING'
        ? 'Cần chú ý'
        : 'Môi trường tốt';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <View style={styles.iconCircle}>
            <Ionicons name="sparkles" size={18} color="#15803D" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>TRỢ LÝ AI CANH TÁC</Text>
            <Text style={styles.title} numberOfLines={1}>
              Phân tích thông minh{zoneName ? ` · ${zoneName}` : ''}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.analyzeBtn, analyzing && { opacity: 0.6 }]}
          disabled={analyzing}
          onPress={() => void handleAnalyze()}
        >
          {analyzing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="sparkles-outline" size={14} color="#FFFFFF" />
          )}
          <Text style={styles.analyzeBtnText}>
            {analyzing ? 'Đang phân tích...' : analysis ? 'Phân tích lại' : 'Phân tích AI'}
          </Text>
        </TouchableOpacity>
      </View>

      {analysisError ? <Text style={styles.errorText}>{analysisError}</Text> : null}

      {analysis ? (
        <View style={styles.resultBox}>
          <View style={styles.resultHeader}>
            <Text style={styles.headline}>{analysis.headline}</Text>
            <StatusBadge text={statusText} color={statusColor} />
          </View>
          <Text style={styles.summary}>{analysis.summary}</Text>

          <View style={styles.adviceBox}>
            <Text style={styles.adviceTitle}>Đề xuất tưới tiêu</Text>
            <Text style={styles.adviceText}>{analysis.irrigationAdvice}</Text>
          </View>

          {analysis.recommendations.map((item, idx) => (
            <View key={idx} style={styles.recRow}>
              <Ionicons name="checkmark-circle" size={15} color="#16A34A" style={{ marginTop: 2 }} />
              <Text style={styles.recText}>{item}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.hintText}>
          Nhấn "Phân tích AI" để tổng hợp số liệu 4 cảm biến từ ESP32, loại cây trồng và đề xuất
          ngưỡng tưới phù hợp.
        </Text>
      )}

      <View style={styles.chatDivider} />
      <Text style={styles.chatLabel}>Hỏi nhanh trợ lý AI</Text>

      <View style={styles.chipRow}>
        {QUICK_QUESTIONS.map((q) => (
          <TouchableOpacity
            key={q}
            disabled={chatLoading}
            onPress={() => void askQuestion(q)}
            style={styles.chip}
          >
            <Text style={styles.chipText}>{q}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {messages.map((m, idx) => (
        <View
          key={idx}
          style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.aiBubble]}
        >
          <Text style={m.role === 'user' ? styles.userBubbleText : styles.aiBubbleText}>
            {m.content}
          </Text>
        </View>
      ))}

      {chatLoading ? (
        <View style={[styles.bubble, styles.aiBubble, { flexDirection: 'row', gap: 8 }]}>
          <ActivityIndicator size="small" color="#15803D" />
          <Text style={styles.aiBubbleText}>Đang tổng hợp dữ liệu...</Text>
        </View>
      ) : null}

      {chatError ? <Text style={styles.errorText}>{chatError}</Text> : null}

      <View style={styles.inputRow}>
        <TextInput
          value={question}
          onChangeText={setQuestion}
          placeholder="Nhập câu hỏi về khu vực này..."
          placeholderTextColor="#94A3B8"
          editable={!chatLoading}
          style={styles.input}
          returnKeyType="send"
          onSubmitEditing={() => void askQuestion(question)}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!question.trim() || chatLoading) && { opacity: 0.45 }]}
          disabled={!question.trim() || chatLoading}
          onPress={() => void askQuestion(question)}
        >
          <Ionicons name="send" size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 10, fontWeight: '800', color: '#15803D', letterSpacing: 0.8 },
  title: { fontSize: 14, fontWeight: '700', color: '#0F172A', marginTop: 1 },
  analyzeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#15803D',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  analyzeBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  hintText: { fontSize: 12, color: '#64748B', marginTop: 12, lineHeight: 18 },
  errorText: {
    fontSize: 12,
    color: '#B91C1C',
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
  },
  resultBox: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headline: { fontSize: 13, fontWeight: '700', color: '#0F172A', flex: 1 },
  summary: { fontSize: 12, color: '#334155', lineHeight: 18 },
  adviceBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  adviceTitle: { fontSize: 11, fontWeight: '700', color: '#1D4ED8' },
  adviceText: { fontSize: 12, color: '#1E3A8A', marginTop: 3, lineHeight: 17 },
  recRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  recText: { fontSize: 12, color: '#334155', flex: 1, lineHeight: 17 },
  chatDivider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 12 },
  chatLabel: { fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: { fontSize: 11, color: '#334155', fontWeight: '600' },
  bubble: { borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8, marginTop: 6 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#15803D', maxWidth: '88%' },
  aiBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: '94%',
  },
  userBubbleText: { color: '#FFFFFF', fontSize: 12, lineHeight: 17 },
  aiBubbleText: { color: '#1E293B', fontSize: 12, lineHeight: 17 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    fontSize: 12,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
