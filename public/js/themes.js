// Temáticas: artistas por época y por estilo. Se usan para buscar canciones (iTunes / Deezer).
export const THEME_GROUPS = [
  { title: 'Por época', list: {
    '🎸 Pop español 80s': ['Mecano','Hombres G','Alaska y Dinarama','Nacha Pop','Duncan Dhu','Los Secretos','Radio Futura','Miguel Bosé','Loquillo','Ana Belén','Tino Casal','Objetivo Birmania'],
    '📼 Pop español 90s': ['La Oreja de Van Gogh','Alejandro Sanz','Presuntos Implicados','Los Rodríguez','Amaral','Jarabe de Palo','Estopa','Rosana','Ketama','M-Clan','Café Quijano','Marta Sánchez'],
    '💿 Pop español 2000s': ['El Canto del Loco','David Bisbal','Chenoa','Malú','David Bustamante','Melendi','Pereza','Fito y Fitipaldis','Dani Martín','Merche','Efecto Mariposa','La Quinta Estación'],
    '🔥 Pop español actual': ['Aitana','Rosalía','Pablo Alborán','Manuel Carrasco','Lola Índigo','Quevedo','C. Tangana','Nathy Peluso','Abraham Mateo','Cepeda','Dani Fernández','Blanca Paloma'],
    '📻 Hits internacionales 80s': ['Michael Jackson','Madonna','Prince','a-ha','Duran Duran','Cyndi Lauper','Whitney Houston','Phil Collins','George Michael','Tears for Fears','Depeche Mode','Wham!'],
    '🕺 Hits internacionales 90s': ['Backstreet Boys','Spice Girls','Britney Spears','Celine Dion','Mariah Carey','Take That','Robbie Williams','Ace of Base','Aqua','Savage Garden','*NSYNC','Shania Twain'],
    '🎤 Hits internacionales 2000s': ['Beyoncé','Rihanna','Black Eyed Peas','Katy Perry','Lady Gaga','Kelly Clarkson','Avril Lavigne','P!nk','Usher','Justin Timberlake','Christina Aguilera','Maroon 5'],
    '⭐ Éxitos actuales': ['Dua Lipa','The Weeknd','Taylor Swift','Billie Eilish','Harry Styles','Olivia Rodrigo','Sabrina Carpenter','Ariana Grande','Doja Cat','Ed Sheeran','Bruno Mars','Imagine Dragons'],
    '🌴 Años 60 y 70': ['The Beatles','ABBA','Bee Gees','Elvis Presley','Fleetwood Mac','Eagles','Stevie Wonder','Elton John','Rod Stewart','The Rolling Stones','Creedence Clearwater Revival','Carpenters']
  }},
  { title: 'Por estilo', list: {
    '🤘 Rock clásico': ['Queen','Led Zeppelin','AC/DC','The Rolling Stones','Pink Floyd','Guns N\' Roses','Nirvana','Bon Jovi','U2','Scorpions','Aerosmith','Dire Straits'],
    '🇪🇸 Rock español': ['Héroes del Silencio','Extremoduro','Barricada','Los Suaves','Rosendo','Platero y Tú','Marea','Leño','Obús','Siniestro Total','Burning','Los Enemigos'],
    '🎸 Rock de los 90 y 2000': ['Nirvana','Pearl Jam','Red Hot Chili Peppers','Green Day','Foo Fighters','Linkin Park','Blink-182','The Killers','Muse','Coldplay','Oasis','Radiohead'],
    '🕶️ Indie español': ['Vetusta Morla','Izal','Love of Lesbian','Lori Meyers','Sidonie','Supersubmarina','Second','Dorian','Viva Suecia','Carolina Durante','Hinds','Zahara'],
    '🌶️ Reggaeton clásico': ['Daddy Yankee','Don Omar','Wisin & Yandel','Tego Calderón','Plan B','Zion & Lennox','Arcángel','Ivy Queen','Nicky Jam','Alexis & Fido','Héctor el Father','Tito El Bambino'],
    '💃 Latino y reggaeton actual': ['Bad Bunny','Karol G','J Balvin','Maluma','Ozuna','Rauw Alejandro','Feid','Anuel AA','Myke Towers','Sech','Jhay Cortez','Mora'],
    '🌎 Pop latino': ['Shakira','Ricky Martin','Enrique Iglesias','Luis Miguel','Chayanne','Juanes','Carlos Vives','Marc Anthony','Thalía','Ricardo Arjona','Camilo','Sebastián Yatra'],
    '💞 Baladas románticas': ['Alejandro Sanz','Pablo Alborán','Manuel Carrasco','David Bisbal','Camilo','Sam Smith','Adele','Ed Sheeran','Lewis Capaldi','Whitney Houston','Celine Dion','Luis Fonsi'],
    '🪩 Dance y eurodance': ['2 Unlimited','Snap!','Haddaway','La Bouche','Culture Beat','Real McCoy','Corona','Aqua','Vengaboys','Eiffel 65','David Guetta','Calvin Harris'],
    '🎤 Hip hop': ['Eminem','Kendrick Lamar','Drake','Jay-Z','50 Cent','Snoop Dogg','2Pac','Nas','Kanye West','Outkast','The Notorious B.I.G.','Dr. Dre'],
    '🥁 Flamenco y rumba': ['Estopa','Ketama','Gipsy Kings','Camarón de la Isla','Pitingo','Diego el Cigala','Niña Pastori','Los del Río','Chambao','Rosario','Los Chichos','Los Chunguitos']
  }}
];
export const MIX = '🎲 Mezcla de todo';
export const PRESETS = {};
THEME_GROUPS.forEach(g => Object.assign(PRESETS, g.list));
PRESETS[MIX] = null;   // se arma al cargar con artistas al azar de todas las temáticas
