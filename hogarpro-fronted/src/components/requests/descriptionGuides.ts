export const defaultDescriptionGuide = {
 placeholder:'Ej. Describe brevemente qué necesitas reparar, instalar o revisar y en qué parte del hogar.',
 hint:'Incluye detalles útiles (qué ocurre, desde cuándo y qué ambiente o equipo necesita atención) para recibir una cotización precisa.'
};

export const descriptionGuides: Record<string,{placeholder:string;hint:string}> = {
 gasfiteria:{
  placeholder:'Ej. El lavadero pierde agua por la unión inferior. Necesito revisar y reparar la fuga.',
  hint:'Indica qué artefacto falla (caño, inodoro, ducha, tubería), si hay fuga activa y si necesitas repuestos.'
 },
 electricidad:{
  placeholder:'Ej. El tomacorriente de la cocina chispea y salta la llave térmica al conectar la licuadora.',
  hint:'Indica qué ambiente afecta, si la llave térmica baja y cuántos puntos eléctricos requieren revisión.'
 },
 limpieza:{
  placeholder:'Ej. Limpieza profunda de departamento de 2 dormitorios, cocina y 1 baño.',
  hint:'Indica el tipo de espacio, cantidad de ambientes y si cuentas con insumos de limpieza.'
 },
 carpinteria:{
  placeholder:'Ej. La puerta del dormitorio no cierra bien y una bisagra está suelta.',
  hint:'Indica el mueble o puerta, el material si lo conoces y medidas aproximadas del ajuste o reparación.'
 },
 electrodomesticos:{
  placeholder:'Ej. Lavadora LG de 12 kg no centrifuga y muestra código de error al terminar el lavado.',
  hint:'Indica el equipo, marca, modelo aproximado y qué falla o ruido presenta.'
 },
 'soporte-tecnico':{
  placeholder:'Ej. Laptop Windows 11 está muy lenta y se desconecta del Wi-Fi cada pocos minutos.',
  hint:'Indica el equipo (PC, laptop, impresora o red), sistema operativo y desde cuándo ocurre el fallo.'
 }
};
