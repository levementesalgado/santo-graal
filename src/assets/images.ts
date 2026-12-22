import { assetUrl } from '@/lib/base'

const image = (name: string) => assetUrl(`images/${name}`)

export const IMAGES: Record<string, string> = {
  HEATMAP_EFICIENCIA_2: image("heatmap_eficiencia.png"),
  HEATMAP_EFICIENCIA_8: image("heatmap_eficiencia.png"),
  MATRIZ_EFICIENCIA_10: image("matriz_eficiencia.png"),
  MATRIZ_EFICIENCIA_4: image("matriz_eficiencia.png"),
  PARTICIPACAO_TIPO_3: image("participacao_tipo.png"),
  PARTICIPACAO_TIPO_9: image("participacao_tipo.png"),
  PRODUCAO_EVOLUCAO_TOP5_1: image("producao_evolucao_top5.png"),
  PRODUCAO_EVOLUCAO_TOP5_7: image("producao_evolucao_top5.png"),
  PRODUCAO_TOTAL_UF_12: image("producao_total_uf.png"),
  PRODUCAO_TOTAL_UF_6: image("producao_total_uf.png"),
  PRODUTIVIDADE_MEDIA_UF_11: image("produtividade_media_uf.png"),
  PRODUTIVIDADE_MEDIA_UF_5: image("produtividade_media_uf.png"),
};
