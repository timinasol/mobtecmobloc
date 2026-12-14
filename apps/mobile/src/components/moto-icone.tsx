import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View } from 'react-native';
import { corClara, hexDaCor } from '@mobloc/shared';
import { cores } from '@/lib/theme';

/** Moto elétrica desenhada na cor cadastrada da frota ("Preta", "Azul"...). */
export function MotoIcone({ cor, tamanho = 64 }: { cor: string | null | undefined; tamanho?: number }) {
  const hex = hexDaCor(cor);
  const clara = corClara(hex);
  return (
    <View
      accessible
      accessibilityLabel={`Moto ${cor || ''}`.trim()}
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        alignItems: 'center',
        justifyContent: 'center',
        // Cor clara (branca, prata) ganha fundo escuro para não sumir no cartão branco.
        backgroundColor: clara ? cores.navy : `${hex}1F`,
      }}
    >
      <MaterialCommunityIcons name="moped-electric" size={tamanho * 0.62} color={hex} />
    </View>
  );
}
