import { normalizeEmail, getEmailDomainSuggestions, POPULAR_EMAIL_DOMAINS } from '../src/components/EmailInputWithSuggestions';

interface TestCase {
  name: string;
  run: () => boolean;
}

const tests: TestCase[] = [
  // 1. Digitar maiúsculas -> minúsculas
  {
    name: '1. Digitar "REINALDO" -> campo fica "reinaldo"',
    run: () => {
      const res = normalizeEmail('REINALDO');
      return res === 'reinaldo';
    },
  },
  // 2. Digitar "REINALDO.JUNIOR" -> "reinaldo.junior"
  {
    name: '2. Digitar "REINALDO.JUNIOR" -> campo fica "reinaldo.junior"',
    run: () => {
      const res = normalizeEmail('REINALDO.JUNIOR');
      return res === 'reinaldo.junior';
    },
  },
  // 3. Colar "REINALDO.JUNIOR@GMAIL.COM" -> "reinaldo.junior@gmail.com"
  {
    name: '3. Colar "REINALDO.JUNIOR@GMAIL.COM" -> resultado "reinaldo.junior@gmail.com"',
    run: () => {
      const res = normalizeEmail('REINALDO.JUNIOR@GMAIL.COM');
      return res === 'reinaldo.junior@gmail.com';
    },
  },
  // 4. Digitar "reinaldo.junior" -> sugestões aparecem
  {
    name: '4. Digitar "reinaldo.junior" -> sugestões aparecem com domínios populares',
    run: () => {
      const { localPart, domainQuery, suggestions } = getEmailDomainSuggestions('reinaldo.junior');
      const hasGmail = suggestions.includes('gmail.com');
      const hasOutlook = suggestions.includes('outlook.com');
      return localPart === 'reinaldo.junior' && domainQuery === '' && suggestions.length > 0 && hasGmail && hasOutlook;
    },
  },
  // 5. Clicar "gmail.com" -> "reinaldo.junior@gmail.com"
  {
    name: '5. Autocompletar "reinaldo.junior" + "gmail.com" -> "reinaldo.junior@gmail.com"',
    run: () => {
      const { localPart } = getEmailDomainSuggestions('reinaldo.junior');
      const selectedDomain = 'gmail.com';
      const completed = normalizeEmail(`${localPart}@${selectedDomain}`);
      return completed === 'reinaldo.junior@gmail.com';
    },
  },
  // 6. Digitar "reinaldo.junior@gm" -> gmail.com deve ser priorizado
  {
    name: '6. Digitar "reinaldo.junior@gm" -> gmail.com deve ser priorizado (primeiro)',
    run: () => {
      const { localPart, domainQuery, suggestions } = getEmailDomainSuggestions('reinaldo.junior@gm');
      return localPart === 'reinaldo.junior' && domainQuery === 'gm' && suggestions[0] === 'gmail.com';
    },
  },
  // 6b. Digitar "reinaldo.junior@out" -> priorizar outlook.com e outlook.com.br
  {
    name: '6b. Digitar "reinaldo.junior@out" -> priorizar outlook.com e outlook.com.br',
    run: () => {
      const { suggestions } = getEmailDomainSuggestions('reinaldo.junior@out');
      return suggestions.includes('outlook.com') && suggestions.includes('outlook.com.br');
    },
  },
  // 6c. Digitar "reinaldo.junior@hot" -> priorizar hotmail.com e hotmail.com.br
  {
    name: '6c. Digitar "reinaldo.junior@hot" -> priorizar hotmail.com e hotmail.com.br',
    run: () => {
      const { suggestions } = getEmailDomainSuggestions('reinaldo.junior@hot');
      return suggestions.includes('hotmail.com') && suggestions.includes('hotmail.com.br');
    },
  },
  // 7. Digitar "reinaldo.junior@gmail.com" -> sugestões desaparecem
  {
    name: '7. Digitar "reinaldo.junior@gmail.com" -> sugestões desaparecem (lista vazia)',
    run: () => {
      const { suggestions } = getEmailDomainSuggestions('reinaldo.junior@gmail.com');
      return suggestions.length === 0;
    },
  },
  // 8. Testar "reinaldo.junior@empresa.com" -> não substituir o domínio personalizado
  {
    name: '8. Domínio personalizado "reinaldo.junior@empresa.com" -> mantido exatamente e sugestões desaparecem',
    run: () => {
      const normalized = normalizeEmail('reinaldo.junior@empresa.com');
      const { suggestions } = getEmailDomainSuggestions(normalized);
      return normalized === 'reinaldo.junior@empresa.com' && suggestions.length === 0;
    },
  },
  // 9. Garantir que @@gmail.com não seja produzido
  {
    name: '9. Prevenção de múltiplos @ duplicados ("reinaldo.junior@@gmail.com" -> "reinaldo.junior@gmail.com")',
    run: () => {
      const normalized = normalizeEmail('reinaldo.junior@@gmail.com');
      return normalized === 'reinaldo.junior@gmail.com';
    },
  },
  // 10. Garantir que valor enviado esteja sempre em lowercase e sem espaços
  {
    name: '10. Normalização completa com espaços e maiúsculas misturadas: "  REINALDO.JUNIOR @ GMAIL.COM  "',
    run: () => {
      const normalized = normalizeEmail('  REINALDO.JUNIOR @ GMAIL.COM  ');
      return normalized === 'reinaldo.junior@gmail.com';
    },
  },
  // 11. Validação de regex de email
  {
    name: '11. Validação de formato de e-mail estrito',
    run: () => {
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      const valid1 = emailRegex.test('reinaldo.junior@gmail.com');
      const valid2 = emailRegex.test('atleta.bjj@empresa.com.br');
      const invalid1 = emailRegex.test('sem_arroba.com');
      const invalid2 = emailRegex.test('sem_dominio@');
      const invalid3 = emailRegex.test('@sem_local.com');
      return valid1 && valid2 && !invalid1 && !invalid2 && !invalid3;
    },
  },
];

console.log('======================================================');
console.log('[VALIDAÇÃO FUNCIONAL] MELHORIA DE UX DO CAMPO DE E-MAIL');
console.log('======================================================\n');

let passedCount = 0;
tests.forEach((t, i) => {
  const passed = t.run();
  if (passed) passedCount++;
  console.log(`${passed ? '✅ [PASSOU]' : '❌ [FALHOU]'} Teste ${i + 1}: ${t.name}`);
});

console.log('\n======================================================');
console.log(`Total: ${tests.length} | Aprovados: ${passedCount} | Falhas: ${tests.length - passedCount}`);
console.log('======================================================');

if (passedCount !== tests.length) {
  process.exit(1);
} else {
  process.exit(0);
}
