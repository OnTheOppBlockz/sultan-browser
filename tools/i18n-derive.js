// Makes the regional variants from their closest written translation:
//   en-GB from English, es-419 from es, pt-PT from pt-BR, zh-TW from zh-CN (OpenCC, Taiwan phrases)
// Run: node tools/i18n-derive.js   (then node tools/i18n-build.js)
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '..', 'i18n-src');
const read = (c) => fs.readFileSync(path.join(SRC, c + '.txt'), 'utf8');
const write = (c, s) => fs.writeFileSync(path.join(SRC, c + '.txt'), s);
const apply = (text, rules) => { for (const [a, b] of rules) text = text.replace(a, b); return text; };

// en-GB: British spelling of the few words that differ
const en = read('en').split('\n').filter((l) => l.length);
const gb = [[/\bFavorites\b/g, 'Favourites'], [/\bfavorites\b/g, 'favourites'], [/\bFavorite\b/g, 'Favourite'], [/\bfavorite\b/g, 'favourite'],
  [/\bColor\b/g, 'Colour'], [/\bcolor\b/g, 'colour'], [/\bTheater\b/g, 'Theatre'], [/\btheater\b/g, 'theatre'], [/\bCanceled\b/g, 'Cancelled'],
  [/\banalyzed\b/g, 'analysed'], [/\bminimized\b/g, 'minimised'], [/\bPostcode\b/g, 'Postcode'], [/\bState or region\b/g, 'County or region']];
const gbLines = [];
en.forEach((l, i) => { const v = apply(l, gb); if (v !== l) gbLines.push((i + 1) + '|' + v); });
write('en-GB', gbLines.join('\n') + '\n');

// es-419: Latin American usage
if (fs.existsSync(path.join(SRC, 'es.txt'))) write('es-419', apply(read('es'), [
  [/vídeo/g, 'video'], [/Vídeo/g, 'Video'], [/ratón/g, 'mouse'], [/¿Has olvidado la contraseña\?/g, '¿Olvidaste la contraseña?'],
  [/Ya la he guardado/g, 'Ya la guardé'], [/la has escrito/g, 'la escribiste'], [/Añadiendo/g, 'Agregando'], [/añadiendo/g, 'agregando'],
  [/Añadid/g, 'Agregad'], [/añadid/g, 'agregad'], [/Añadir/g, 'Agregar'], [/añadir/g, 'agregar'], [/Añade/g, 'Agrega'], [/añade/g, 'agrega'],
  [/Se añadió/g, 'Se agregó'], [/añadió/g, 'agregó'], [/Púlsala/g, 'Presiónala'], [/Pulsa/g, 'Presiona'], [/pulsa/g, 'presiona'], [/Mantén/g, 'Mantén'],
  [/Apúntala/g, 'Anótala'], [/Apunta/g, 'Anota'], [/se ha bloqueado/g, 'se bloqueó'], [/Sultan lo ha borrado todo y se ha restablecido/g, 'Sultan borró todo y se restableció'],
  [/El archivo se ha eliminado/g, 'El archivo se eliminó'], [/no lo ha tocado/g, 'no lo tocó'], [/Sultan lo ha dejado/g, 'Sultan lo dejó'],
  [/memoria USB/g, 'memoria USB'], [/Provincia o región/g, 'Estado o región'], [/El tiempo/g, 'Clima'], [/Mayús/g, 'Shift'], [/Intro\)/g, 'Enter)'],
]));

// pt-PT: European Portuguese words and spelling (whole words only)
const W = (from, to) => [new RegExp('(?<![\\p{L}-])' + from + '(?![\\p{L}])', 'gu'), to];
if (fs.existsSync(path.join(SRC, 'pt-BR.txt'))) write('pt-PT', apply(read('pt-BR'), [
  W('Os downloads desta sessão', 'As transferências desta sessão'), W('Nenhum download ainda', 'Ainda não há transferências'), W('Falha no download', 'Falha na transferência'),
  W('Download perigoso bloqueado', 'Transferência perigosa bloqueada'), W('Bloquear downloads perigosos', 'Bloquear transferências perigosas'),
  W('velocidade de download e upload', 'velocidade de transferência e envio'), W('os salvou', 'os guardou'),
  W('da tela dividida', 'do ecrã dividido'), W('em uma', 'numa'), W('em um', 'num'),
  W('da tela', 'do ecrã'), W('na tela', 'no ecrã'), W('A tela', 'O ecrã'), W('a tela', 'o ecrã'), W('em tela cheia', 'em ecrã inteiro'),
  W('Tela cheia', 'Ecrã inteiro'), W('tela cheia', 'ecrã inteiro'), W('Tela dividida', 'Ecrã dividido'), W('tela dividida', 'ecrã dividido'),
  W('compartilhamento', 'partilha'), W('Compartilhamento', 'Partilha'), W('pen drive', 'pen USB'),
  W('Arquivos', 'Ficheiros'), W('arquivos', 'ficheiros'), W('Arquivo', 'Ficheiro'), W('arquivo', 'ficheiro'), W('Tela', 'Ecrã'), W('tela', 'ecrã'),
  W('Usuário', 'Utilizador'), W('usuário', 'utilizador'),
  W('Salvando', 'A guardar'), W('salvando', 'a guardar'), W('Salvar', 'Guardar'), W('salvar', 'guardar'), W('Salvos', 'Guardados'), W('salvos', 'guardados'),
  W('Salvo', 'Guardado'), W('salvo', 'guardado'), W('Salvas', 'Guardadas'), W('salvas', 'guardadas'), W('Salva', 'Guardada'), W('salva', 'guardada'), W('Salve', 'Guarde'), W('salve', 'guarde'), W('salvá-lo', 'guardá-lo'),
  W('Senhas', 'Palavras-passe'), W('senhas', 'palavras-passe'), W('Senha', 'Palavra-passe'), W('senha', 'palavra-passe'),
  W('Baixar', 'Transferir'), W('baixar', 'transferir'), W('baixa', 'transfere'), W('baixados', 'transferidos'), W('Downloads', 'Transferências'), W('downloads', 'transferências'), W('Download', 'Transferência'), W('download', 'transferência'),
  W('Mouse', 'Rato'), W('mouse', 'rato'), W('Registro', 'Registo'), W('registro', 'registo'), W('Contato', 'Contacto'), W('contato', 'contacto'),
  W('Carregando', 'A carregar'), W('Abrindo', 'A abrir'), W('Adicionando', 'A adicionar'), W('Exportando', 'A exportar'), W('Procurando', 'A procurar'),
  W('Tocando', 'A reproduzir'), W('Repetindo', 'A repetir'), W('Bloqueando', 'A bloquear'), W('sendo configurado', 'a ser configurado'), W('Dormindo', 'A dormir'), W('dormindo', 'a dormir'),
  W('Configurações', 'Definições'), W('configurações', 'definições'), W('Excluir', 'Eliminar'), W('excluir', 'eliminar'), W('Exclua', 'Elimine'), W('exclua', 'elimine'), W('Exclui', 'Elimina'), W('excluído', 'eliminado'),
  W('CEP', 'Código postal'), W('Clima', 'Meteorologia'), W('off-line', 'offline'), W('Gerenciar', 'Gerir'), W('time', 'time'),
]));

// zh-TW: Traditional characters and Taiwan wording (OpenCC)
if (fs.existsSync(path.join(SRC, 'zh-CN.txt'))) {
  const OpenCC = require('opencc-js');
  const conv = OpenCC.Converter({ from: 'cn', to: 'twp' });
  // Taiwan wording OpenCC leaves out in some phrases, and Taiwan's quotation marks
  const tw = (t) => apply(conv(t), [[/搜索/g, '搜尋'], [/標籤頁/g, '分頁'], [/收藏夾/g, '收藏'], [/“/g, '「'], [/”/g, '」'], [/視頻/g, '影片']]);
  write('zh-TW', read('zh-CN').split('\n').map((l) => { const m = l.match(/^(\d+\|)(.*)$/); return m ? m[1] + tw(m[2]) : l; }).join('\n'));
}
console.log('derived: en-GB, es-419' + (fs.existsSync(path.join(SRC, 'pt-PT.txt')) ? ', pt-PT' : '') + (fs.existsSync(path.join(SRC, 'zh-TW.txt')) ? ', zh-TW' : ''));
