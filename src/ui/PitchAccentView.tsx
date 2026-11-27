import { StyleSheet, Text, View } from 'react-native';
import type { PitchAccent } from '../engine';
import { colors, common } from './theme';

const SMALL_KANA = new Set([...'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ']);

/** Splits kana into morae, joining small kana onto the preceding one. */
export function morae(reading: string): string[] {
  const out: string[] = [];
  for (const ch of reading) {
    if (SMALL_KANA.has(ch) && out.length > 0) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/** Whether each mora (plus a trailing particle position) is high, for a downstep position. */
function highs(count: number, downstep: number): boolean[] {
  return Array.from({ length: count + 1 }, (_, i) => {
    if (downstep === 0) return i > 0; // heiban
    if (downstep === 1) return i === 0; // atamadaka
    return i > 0 && i < downstep; // nakadaka / odaka
  });
}

function Pattern({ reading, downstep }: { reading: string; downstep: number }) {
  const ms = morae(reading);
  const hs = highs(ms.length, downstep);
  return (
    <View style={styles.pattern} accessibilityLabel={`${reading} [${downstep}]`}>
      {ms.map((m, i) => (
        <Text
          key={i}
          style={[
            styles.mora,
            hs[i] && styles.high,
            hs[i] && !hs[i + 1] && i + 1 < hs.length && downstep !== 0 && styles.drop,
          ]}
        >
          {m}
        </Text>
      ))}
      <Text style={styles.number}>[{downstep}]</Text>
    </View>
  );
}

export function PitchAccentView({ pitches }: { pitches: PitchAccent[] }) {
  if (pitches.length === 0) return null;
  return (
    <View style={styles.container}>
      {pitches.map((p, i) => (
        <View key={i} style={styles.line}>
          {p.positions.map((pos, j) =>
            typeof pos.position === 'number' ? (
              <Pattern key={j} reading={p.reading} downstep={pos.position} />
            ) : (
              <Text key={j} style={common.body}>
                {p.reading} {pos.position}
              </Text>
            ),
          )}
          <Text style={common.muted}>{p.dictionaryTitle}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  pattern: { flexDirection: 'row', alignItems: 'center' },
  mora: {
    fontSize: 16,
    color: colors.text,
    paddingTop: 2,
    borderTopWidth: 1.5,
    borderTopColor: 'transparent',
  },
  high: { borderTopColor: colors.accent },
  drop: { borderRightWidth: 1.5, borderRightColor: colors.accent },
  number: { marginLeft: 4, fontSize: 12, color: colors.muted },
});
