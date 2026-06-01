/*
 * OrbitGuard — Monitor Embarcado de Risco de Incêndio
 * ====================================================
 * Implementação Arduino do sistema OrbitGuard de avaliação de risco ambiental.
 *
 * As regras de negócio (limiares e níveis de risco) são idênticas às de
 * risk_engine.py e script.js. Qualquer alteração deve ser refletida nos três arquivos.
 *
 * Hardware:
 *   MCU      : Arduino Uno / Nano
 *   Sensor   : DHT22 (ou DHT11 — alterar DHT_TIPO abaixo)
 *   Display  : LCD 16x2 via I2C (endereço 0x27 ou 0x3F)
 *   LED V    : Pino 9  — risco BAIXO
 *   LED A    : Pino 10 — risco MÉDIO
 *   LED VM   : Pino 11 — risco ALTO
 *   Buzzer   : Pino 12 — somente risco ALTO (não-bloqueante)
 *
 * Bibliotecas necessárias (instalar via Gerenciador de Bibliotecas do Arduino IDE):
 *   - DHT sensor library  por Adafruit
 *   - LiquidCrystal I2C   por Frank de Brabander
 */

#include <DHT.h>
#include <LiquidCrystal_I2C.h>
#include <EEPROM.h>


/* --------------------------------------------------------------------------
   CONFIGURAÇÃO DE HARDWARE
   -------------------------------------------------------------------------- */

#define DHT_PINO      2        // Pino de dados do sensor DHT
#define DHT_TIPO      DHT22    // DHT22 ou DHT11

#define LED_VERDE     9
#define LED_AMARELO   10
#define LED_VERMELHO  11
#define PINO_BUZZER   12

#define LCD_ENDERECO  0x27     // Tentar 0x3F se o display não exibir caracteres
#define LCD_COLUNAS   16
#define LCD_LINHAS    2

#define INTERVALO_LEITURA  3000  // Intervalo entre leituras em milissegundos


/* --------------------------------------------------------------------------
   EEPROM — CONTADOR DE ERROS DE SENSOR
   Registra falhas de leitura em memória não-volátil.
   O valor persiste entre sessões e é exibido no serial na inicialização
   para diagnóstico pós-retorno, conforme requisito do sistema embarcado.
   -------------------------------------------------------------------------- */

#define EEPROM_ADDR_ERROS  0  // Endereço EEPROM para o contador de erros do DHT


/* --------------------------------------------------------------------------
   LIMIARES COMPARTILHADOS
   Valores idênticos aos de risk_engine.py e script.js.
   Qualquer alteração aqui deve ser refletida nos dois outros arquivos.
   -------------------------------------------------------------------------- */

const float LIMIAR_TEMP_ALTO  = 45.0;
const float LIMIAR_TEMP_MEDIO = 35.0;
const float LIMIAR_UM_ALTO    = 30.0;
const float LIMIAR_UM_MEDIO   = 50.0;


/* --------------------------------------------------------------------------
   DEFINIÇÃO DOS NÍVEIS DE RISCO
   -------------------------------------------------------------------------- */

enum CodigoRisco {
  RISCO_BAIXO  = 0,
  RISCO_MEDIO  = 1,
  RISCO_ALTO   = 2
};

struct NivelRisco {
  CodigoRisco  codigo;
  const char*  labelLCD;      // Exibido na linha 2 do LCD (máx. 16 caracteres com espaço de pad)
  const char*  labelSerial;   // Exibido no monitor serial — corresponde aos rótulos do Python/JS
  bool         alertaAtivo;
};

// Definições espelham RISK_LEVELS em risk_engine.py e script.js
const NivelRisco NIVEIS_RISCO[] = {
  { RISCO_BAIXO, ">> RISCO BAIXO  ", "Risco Baixo",    false },
  { RISCO_MEDIO, ">> RISCO MEDIO  ", "Risco Moderado", false },
  { RISCO_ALTO,  ">> RISCO CRITICO", "Risco Critico",  true  },
};


/* --------------------------------------------------------------------------
   OBJETOS DE PERIFÉRICOS
   -------------------------------------------------------------------------- */

DHT               dht(DHT_PINO, DHT_TIPO);
LiquidCrystal_I2C lcd(LCD_ENDERECO, LCD_COLUNAS, LCD_LINHAS);


/* --------------------------------------------------------------------------
   VARIÁVEIS DE ESTADO
   -------------------------------------------------------------------------- */

unsigned long ultimaLeitura   = 0;      // Timestamp da última leitura do sensor
unsigned long inicioBuzzer    = 0;      // Timestamp de quando o buzzer foi ativado
bool          buzzerAtivo     = false;  // Indica se o buzzer está soando
bool          splashConcluido = false;  // Controla a tela de inicialização sem delay()

const unsigned long DURACAO_BUZZER = 500;  // Duração de cada toque do buzzer em ms


/* ==========================================================================
   AVALIAÇÃO DE RISCO
   Função pura — espelha calculate_risk() em risk_engine.py.
   Prioridade: ALTO avaliado primeiro (igual ao Python e ao JS).
   ========================================================================== */

NivelRisco avaliarRisco(float temperatura, float umidade) {
  if (temperatura > LIMIAR_TEMP_ALTO && umidade < LIMIAR_UM_ALTO) {
    return NIVEIS_RISCO[RISCO_ALTO];
  }
  if (temperatura > LIMIAR_TEMP_MEDIO || umidade < LIMIAR_UM_MEDIO) {
    return NIVEIS_RISCO[RISCO_MEDIO];
  }
  return NIVEIS_RISCO[RISCO_BAIXO];
}


/* ==========================================================================
   FUNÇÕES DE SAÍDA
   ========================================================================== */

// Liga exatamente o LED correspondente ao nível de risco. Os demais ficam apagados.
void definirLEDs(CodigoRisco codigo) {
  digitalWrite(LED_VERDE,    codigo == RISCO_BAIXO ? HIGH : LOW);
  digitalWrite(LED_AMARELO,  codigo == RISCO_MEDIO ? HIGH : LOW);
  digitalWrite(LED_VERMELHO, codigo == RISCO_ALTO  ? HIGH : LOW);
}

// Dispara o buzzer de forma não-bloqueante quando risco é ALTO.
// Usa millis() — não chama delay(), portanto o loop principal nunca trava.
void acionarBuzzer(bool deveTocar) {
  if (deveTocar && !buzzerAtivo) {
    tone(PINO_BUZZER, 1000);  // Tom de 1 kHz
    inicioBuzzer = millis();
    buzzerAtivo  = true;
  }
}

// Desliga o buzzer quando a duração configurada expirar.
// Chamado a cada iteração do loop() para verificar o tempo.
void atualizarBuzzer() {
  if (buzzerAtivo && (millis() - inicioBuzzer >= DURACAO_BUZZER)) {
    noTone(PINO_BUZZER);
    buzzerAtivo = false;
  }
}

/*
 * Atualiza o LCD com a leitura atual e o nível de risco avaliado.
 *
 * Layout do display (16x2):
 *   Linha 0:  T:38.2C U:24.1%
 *   Linha 1:  >> RISCO CRITICO
 */
void atualizarLCD(float temperatura, float umidade, NivelRisco risco) {
  lcd.clear();

  // Linha 0 — valores dos sensores
  lcd.setCursor(0, 0);
  lcd.print("T:");
  lcd.print(temperatura, 1);
  lcd.print("C U:");
  lcd.print(umidade, 1);
  lcd.print("%");

  // Linha 1 — rótulo do risco (preenchido com espaços até 16 chars na definição da struct)
  lcd.setCursor(0, 1);
  lcd.print(risco.labelLCD);
}

/*
 * Envia leitura estruturada para o monitor serial.
 * Formato idêntico à saída do console Python para consistência entre plataformas.
 *
 * Exemplo: [OrbitGuard] T=38.2 U=24.1 RISCO=Risco Critico
 */
void imprimirSerial(float temperatura, float umidade, NivelRisco risco) {
  Serial.print("[OrbitGuard] T=");
  Serial.print(temperatura, 1);
  Serial.print(" U=");
  Serial.print(umidade, 1);
  Serial.print(" RISCO=");
  Serial.println(risco.labelSerial);
}


/* ==========================================================================
   CICLO DE VIDA DO ARDUINO
   ========================================================================== */

void setup() {
  Serial.begin(9600);

  // Configurar pinos de saída
  pinMode(LED_VERDE,    OUTPUT);
  pinMode(LED_AMARELO,  OUTPUT);
  pinMode(LED_VERMELHO, OUTPUT);
  pinMode(PINO_BUZZER,  OUTPUT);

  // Garantir que todas as saídas estejam desligadas na inicialização
  digitalWrite(LED_VERDE,    LOW);
  digitalWrite(LED_AMARELO,  LOW);
  digitalWrite(LED_VERMELHO, LOW);
  noTone(PINO_BUZZER);

  // Inicializar LCD e exibir tela de splash
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("  ORBITGUARD    ");
  lcd.setCursor(0, 1);
  lcd.print("  Iniciando...  ");

  // Inicializar sensor DHT
  dht.begin();

  // Ler e exibir o contador de erros da sessão anterior (diagnóstico pós-retorno)
  byte errosAnteriores = EEPROM.read(EEPROM_ADDR_ERROS);
  Serial.println("[OrbitGuard] Sistema inicializado. Monitoramento ativo.");
  Serial.print("[OrbitGuard] Erros de sensor registrados (sessoes anteriores): ");
  Serial.println(errosAnteriores);

  // O splash de 2 segundos é controlado via millis() no loop() — sem delay()
}


void loop() {
  unsigned long agora = millis();

  // Aguardar 2 segundos de splash de forma não-bloqueante antes de iniciar leituras.
  // Usando millis() em vez de delay() para manter o sistema sempre responsivo.
  if (!splashConcluido) {
    if (agora >= 2000) {
      splashConcluido = true;
      lcd.clear();
    } else {
      return;
    }
  }

  // Atualizar estado do buzzer a cada iteração (controle de tempo não-bloqueante)
  atualizarBuzzer();

  // Realizar leitura apenas quando o intervalo configurado tiver decorrido
  if (agora - ultimaLeitura < INTERVALO_LEITURA) {
    return;
  }
  ultimaLeitura = agora;

  // Ler temperatura e umidade do sensor DHT
  float temperatura = dht.readTemperature();
  float umidade     = dht.readHumidity();

  // Validar leitura — DHT retorna NaN em caso de falha de comunicação
  if (isnan(temperatura) || isnan(umidade)) {
    // Incrementar e persistir o contador de erros em memória não-volátil (EEPROM)
    byte contador = EEPROM.read(EEPROM_ADDR_ERROS);
    if (contador < 255) {
      EEPROM.write(EEPROM_ADDR_ERROS, contador + 1);
    }

    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Erro de sensor  ");
    lcd.setCursor(0, 1);
    lcd.print("Cheque a ligacao");
    Serial.print("[OrbitGuard] ERRO: Falha na leitura do DHT. Total de erros: ");
    Serial.println(EEPROM.read(EEPROM_ADDR_ERROS));
    return;
  }

  // Avaliar risco usando as regras de negócio compartilhadas
  NivelRisco risco = avaliarRisco(temperatura, umidade);

  // Acionar todas as saídas físicas
  definirLEDs(risco.codigo);
  acionarBuzzer(risco.alertaAtivo);
  atualizarLCD(temperatura, umidade, risco);
  imprimirSerial(temperatura, umidade, risco);
}
