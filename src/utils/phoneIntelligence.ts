/**
 * Servico de Inteligencia Telefonica, DDI, DDD Geografico e Analise de Origem
 * Identifica pais, estado, regiao metropolitana, operadora provavel e suspeita de bot/VoIP/LID.
 */

export interface PhoneIntelligenceResult {
  phone: string;
  isLid: boolean;
  countryCode: string;
  countryName: string;
  stateRegion: string;
  carrierOrOrigin: string;
  riskScore: number; // 0 (100% seguro) a 100 (ameaca critica)
  suggestedThreatLevel: 'medium' | 'high' | 'critical';
  notes?: string;
}

const BRAZIL_DDD_MAP: Record<string, { state: string; region: string }> = {
  // Sao Paulo
  '11': { state: 'SP', region: 'Sao Paulo - Capital / Regiao Metropolitana' },
  '12': { state: 'SP', region: 'Sao Paulo - Vale do Paraiba / Litoral Norte' },
  '13': { state: 'SP', region: 'Sao Paulo - Baixada Santista / Litoral Sul' },
  '14': { state: 'SP', region: 'Sao Paulo - Bauru / Marilia / Jaú / Botucatu' },
  '15': { state: 'SP', region: 'Sao Paulo - Sorocaba / Itapetininga' },
  '16': { state: 'SP', region: 'Sao Paulo - Ribeirao Preto / Franca / Araraquara' },
  '17': { state: 'SP', region: 'Sao Paulo - Sao Jose do Rio Preto / Barretos' },
  '18': { state: 'SP', region: 'Sao Paulo - Presidente Prudente / Aracatuba' },
  '19': { state: 'SP', region: 'Sao Paulo - Campinas / Piracicaba / Americana' },

  // Rio de Janeiro
  '21': { state: 'RJ', region: 'Rio de Janeiro - Capital / Grande Rio / Niteroi' },
  '22': { state: 'RJ', region: 'Rio de Janeiro - Regiao dos Lagos / Macae / Campos' },
  '24': { state: 'RJ', region: 'Rio de Janeiro - Regiao Serrana / Volta Redonda / Petropolis' },

  // Espirito Santo
  '27': { state: 'ES', region: 'Espirito Santo - Vitoria / Regiao Metropolitana' },
  '28': { state: 'ES', region: 'Espirito Santo - Cachoeiro de Itapemirim / Sul Capixaba' },

  // Minas Gerais
  '31': { state: 'MG', region: 'Minas Gerais - Belo Horizonte / Regiao Metropolitana' },
  '32': { state: 'MG', region: 'Minas Gerais - Juiz de Fora / Zona da Mata' },
  '33': { state: 'MG', region: 'Minas Gerais - Governador Valadares / Teofilo Otoni' },
  '34': { state: 'MG', region: 'Minas Gerais - Uberlandia / Uberaba / Triangulo Mineiro' },
  '35': { state: 'MG', region: 'Minas Gerais - Pocos de Caldas / Pouso Alegre / Sul de Minas' },
  '37': { state: 'MG', region: 'Minas Gerais - Divinopolis / Centro-Oeste Mineiro' },
  '38': { state: 'MG', region: 'Minas Gerais - Montes Claros / Norte de Minas' },

  // Parana
  '41': { state: 'PR', region: 'Parana - Curitiba / Regiao Metropolitana' },
  '42': { state: 'PR', region: 'Parana - Ponta Grossa / Guarapuava' },
  '43': { state: 'PR', region: 'Parana - Londrina / Apucarana' },
  '44': { state: 'PR', region: 'Parana - Maringa / Campo Mourao' },
  '45': { state: 'PR', region: 'Parana - Foz do Iguacu / Cascavel' },
  '46': { state: 'PR', region: 'Parana - Francisco Beltrao / Pato Branco' },

  // Santa Catarina
  '47': { state: 'SC', region: 'Santa Catarina - Joinville / Blumenau / Balneario Camboriu' },
  '48': { state: 'SC', region: 'Santa Catarina - Florianopolis / Criciuma' },
  '49': { state: 'SC', region: 'Santa Catarina - Chapeco / Lages / Oeste' },

  // Rio Grande do Sul
  '51': { state: 'RS', region: 'Rio Grande do Sul - Porto Alegre / Regiao Metropolitana' },
  '53': { state: 'RS', region: 'Rio Grande do Sul - Pelotas / Rio Grande' },
  '54': { state: 'RS', region: 'Rio Grande do Sul - Caxias do Sul / Serra Gaucha' },
  '55': { state: 'RS', region: 'Rio Grande do Sul - Santa Maria / Uruguaiana' },

  // Centro-Oeste
  '61': { state: 'DF', region: 'Distrito Federal - Brasilia / Entorno' },
  '62': { state: 'GO', region: 'Goias - Goiania / Regiao Metropolitana / Anapolis' },
  '64': { state: 'GO', region: 'Goias - Rio Verde / Itumbiara / Caldas Novas' },
  '63': { state: 'TO', region: 'Tocantins - Palmas / Araguaina' },
  '65': { state: 'MT', region: 'Mato Grosso - Cuiaba / Varzea Grande' },
  '66': { state: 'MT', region: 'Mato Grosso - Rondonopolis / Sinop' },
  '67': { state: 'MS', region: 'Mato Grosso do Sul - Campo Grande / Dourados' },

  // Norte
  '68': { state: 'AC', region: 'Acre - Rio Branco' },
  '69': { state: 'RO', region: 'Rondonia - Porto Velho / Ji-Parana' },
  '91': { state: 'PA', region: 'Para - Belem / Regiao Metropolitana' },
  '93': { state: 'PA', region: 'Para - Santarem' },
  '94': { state: 'PA', region: 'Para - Maraba / Carajas' },
  '92': { state: 'AM', region: 'Amazonas - Manaus' },
  '97': { state: 'AM', region: 'Amazonas - Interior / Coari / Tefe' },
  '95': { state: 'RR', region: 'Roraima - Boa Vista' },
  '96': { state: 'AP', region: 'Amapa - Macapa' },

  // Nordeste
  '71': { state: 'BA', region: 'Bahia - Salvador / Regiao Metropolitana' },
  '73': { state: 'BA', region: 'Bahia - Ilheus / Itabuna / Porto Seguro' },
  '74': { state: 'BA', region: 'Bahia - Juazeiro / Senhor do Bonfim' },
  '75': { state: 'BA', region: 'Bahia - Feira de Santana / Alagoinhas' },
  '77': { state: 'BA', region: 'Bahia - Vitoria da Conquista / Barreiras' },
  '79': { state: 'SE', region: 'Sergipe - Aracaju' },
  '81': { state: 'PE', region: 'Pernambuco - Recife / Regiao Metropolitana' },
  '87': { state: 'PE', region: 'Pernambuco - Petrolina / Caruaru / Garanhuns' },
  '82': { state: 'AL', region: 'Alagoas - Maceio' },
  '83': { state: 'PB', region: 'Paraiba - Joao Pessoa / Campina Grande' },
  '84': { state: 'RN', region: 'Rio Grande do Norte - Natal / Mossoro' },
  '85': { state: 'CE', region: 'Ceara - Fortaleza / Regiao Metropolitana' },
  '88': { state: 'CE', region: 'Ceara - Juazeiro do Norte / Sobral' },
  '86': { state: 'PI', region: 'Piaui - Teresina' },
  '89': { state: 'PI', region: 'Piaui - Picos / Floriano' },
  '98': { state: 'MA', region: 'Maranhao - Sao Luis / Regiao Metropolitana' },
  '99': { state: 'MA', region: 'Maranhao - Imperatriz / Caxias' },
};

const INTERNATIONAL_PREFIX_MAP: Array<{ prefix: string; countryCode: string; name: string; highRisk?: boolean }> = [
  { prefix: '234', countryCode: '234', name: 'Nigeria', highRisk: true },
  { prefix: '62', countryCode: '62', name: 'Indonesia', highRisk: true },
  { prefix: '92', countryCode: '92', name: 'Paquistao', highRisk: true },
  { prefix: '880', countryCode: '880', name: 'Bangladesh', highRisk: true },
  { prefix: '254', countryCode: '254', name: 'Quenia', highRisk: true },
  { prefix: '63', countryCode: '63', name: 'Filipinas', highRisk: true },
  { prefix: '91', countryCode: '91', name: 'India' },
  { prefix: '1', countryCode: '1', name: 'Estados Unidos / Canada' },
  { prefix: '44', countryCode: '44', name: 'Reino Unido' },
  { prefix: '351', countryCode: '351', name: 'Portugal' },
  { prefix: '34', countryCode: '34', name: 'Espanha' },
  { prefix: '54', countryCode: '54', name: 'Argentina' },
  { prefix: '595', countryCode: '595', name: 'Paraguai' },
  { prefix: '598', countryCode: '598', name: 'Uruguai' },
  { prefix: '57', countryCode: '57', name: 'Colombia' },
  { prefix: '56', countryCode: '56', name: 'Chile' },
  { prefix: '51', countryCode: '51', name: 'Peru' },
  { prefix: '58', countryCode: '58', name: 'Venezuela' },
  { prefix: '52', countryCode: '52', name: 'Mexico' },
  { prefix: '7', countryCode: '7', name: 'Russia / Cazaquistao' },
  { prefix: '86', countryCode: '86', name: 'China' },
  { prefix: '262', countryCode: '262', name: 'Ilhas Reuniao / Mayotte' },
];

/**
 * Analisa e enriquece os metadados de um numero de telefone ou identificador
 */
export function resolvePhoneNumberDetails(rawPhoneOrJid: string): PhoneIntelligenceResult {
  const isExplicitLid = rawPhoneOrJid.endsWith('@lid');
  const digits = rawPhoneOrJid.split('@')[0].replace(/\D/g, '');

  // 1. Identificacao de WhatsApp Privacy LID (15 digitos sem formatacao normal de celular brasileiro)
  // Exemplo: 262392755830858 (15 digitos, pseudo-aleatorio gerado pelo WhatsApp para privacidade de conta)
  const isProbableLid = isExplicitLid || (digits.length >= 14 && !digits.startsWith('55') && (digits.startsWith('26') || digits.startsWith('10') || digits.startsWith('17') || digits.startsWith('20')));

  if (isProbableLid) {
    return {
      phone: digits,
      isLid: true,
      countryCode: 'LID',
      countryName: 'WhatsApp Privacy Account',
      stateRegion: 'Identificador Interno do WhatsApp (LID)',
      carrierOrOrigin: 'WhatsApp Multi-Device Privacy Identifier',
      riskScore: 20,
      suggestedThreatLevel: 'medium',
      notes: 'Identificador seguro de privacidade do WhatsApp; nao representa DDI internacional real.',
    };
  }

  // 2. Analise de Numero Brasileiro (+55)
  if (digits.startsWith('55') && digits.length >= 12 && digits.length <= 13) {
    const ddd = digits.substring(2, 4);
    const dddInfo = BRAZIL_DDD_MAP[ddd];
    const isMobile = digits.length === 13 && digits.charAt(4) === '9';

    if (dddInfo) {
      return {
        phone: digits,
        isLid: false,
        countryCode: '55',
        countryName: 'Brasil',
        stateRegion: `${dddInfo.state} (DDD ${ddd}) - ${dddInfo.region}`,
        carrierOrOrigin: isMobile ? 'Telefonia Movel Nacional (9 Digitos)' : 'Telefonia Fixa / Comercial',
        riskScore: 50,
        suggestedThreatLevel: 'medium',
      };
    }

    return {
      phone: digits,
      isLid: false,
      countryCode: '55',
      countryName: 'Brasil',
      stateRegion: `Brasil (DDD ${ddd})`,
      carrierOrOrigin: isMobile ? 'Celular Nacional' : 'Telefonia Nacional',
      riskScore: 55,
      suggestedThreatLevel: 'medium',
    };
  }

  // 3. Analise de DDI Internacional
  for (const item of INTERNATIONAL_PREFIX_MAP) {
    if (digits.startsWith(item.prefix)) {
      const riskScore = item.highRisk ? 95 : 75;
      const threatLevel = item.highRisk ? 'critical' : 'high';
      return {
        phone: digits,
        isLid: false,
        countryCode: item.countryCode,
        countryName: item.name,
        stateRegion: item.highRisk ? `${item.name} (Regiao Critica de Botnets/Spam)` : item.name,
        carrierOrOrigin: item.highRisk ? 'Prefixo Internacional de Alto Risco / Possivel VoIP' : 'Telefonia Internacional',
        riskScore,
        suggestedThreatLevel: threatLevel,
        notes: item.highRisk ? 'Origem frequentemente associada a ataques automatizados e spam' : undefined,
      };
    }
  }

  // 4. Origem Internacional Nao Mapeada
  return {
    phone: digits,
    isLid: false,
    countryCode: digits.substring(0, 3) || '???',
    countryName: 'Origem Internacional Desconhecida',
    stateRegion: 'Internacional',
    carrierOrOrigin: digits.length <= 6 ? 'Prefixo / Faixa Curta' : 'Telefonia Desconhecida / VoIP',
    riskScore: 70,
    suggestedThreatLevel: 'high',
  };
}
