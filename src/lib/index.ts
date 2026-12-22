export const ROUTE_PATHS: Record<string, string> = {
  DASHBOARD: '/',
  ANALYTICS: '/analise-avancada',
  REGIONAL: '/analise-regional',
  PREDICTIONS: '/modelos-preditivos',
  DATA_MANAGEMENT: '/gerenciamento-dados',
}

export const calculateProductivity = (production: number, area: number): number => {
  if (area === 0) return 0
  return (production / area) * 1000
}

export const generateRecommendations = (data: {
  productivity: number
  area: number
  region: string
  crop: string
}): string[] => {
  const recommendations: string[] = []

  if (data.productivity < 1500) {
    recommendations.push('Adoção de sistemas de irrigação e renovação de parque cafeeiro para aumentar produtividade base.')
  }

  if (data.area > 500 && data.productivity < 2500) {
    recommendations.push('Intensificação do manejo nutricional em áreas extensas para otimização de custos fixos.')
  }

  if (data.region === 'SUDESTE' && data.crop.toLowerCase().includes('arábica')) {
    recommendations.push('Monitoramento rigoroso de variáveis climáticas para mitigação de riscos de geada e seca prolongada.')
  }

  if (recommendations.length === 0) {
    recommendations.push('Manutenção de protocolos atuais e investimento em certificações de sustentabilidade.')
  }

  return recommendations
}
