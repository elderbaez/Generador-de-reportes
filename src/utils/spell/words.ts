/** Palabras correctas que el diccionario general no trae: obra, computación y voseo. */
export const EXTRA_WORDS = `
hormigonado hormigonada hormigonados hormigonadas hormigonar subrasante subrasantes contrapiso contrapisos cabriada cabriadas
cielorraso cielorrasos cielorrazo georreferenciación georreferenciado georreferenciada georreferenciados georreferenciadas
batimetría batimétrico batimétrica impermeabilización impermeabilizaciones impermeabilizante plastificante plastificantes superplastificante
premoldeado premoldeada premoldeados premoldeadas prefabricado subbase subbases sobrecimiento sobrecimientos encadenado encadenados
portland pretensado pretensada postesado postesada geotextil geotextiles geomembrana geomembranas geogrilla geomalla bituminoso
retroexcavadora retroexcavadoras motoniveladora motoniveladoras vibrocompactador vibrocompactadora autohormigonera hidrosiembra
electroducto electroductos portaelectrodo termomagnética termomagnéticas luminaria luminarias tomacorriente tomacorrientes
fotovoltaico fotovoltaica pluviometría pluviométrico pluviométrica ensayo escurrimiento desagüe desagües alcantarillado
porcelanato porcelanatos durlock drywall steel framing isopanel isopaneles policarbonato poliestireno poliuretano
fiscalizador fiscalizadora contratante subcontratista subcontratistas subcontrato subcontratos preoperacional
cronograma cronogramas reprogramación reprogramado reprogramada cuantificación microfisura microfisuras fisuración
climatológico climatológica climatológicos climatológicas reflectivo reflectiva reflectivos reflectivas renumerar renumera renumeran
reacomodar reacomoda reacomodan descargalo guardalo copialo pegalo subilo revisalo
banner banners mouse iphone ipad android minimal serif serifa toroide pixelado cant ref
excel word pdf csv json html web online email mail link gantt pareto sigma dron drones software hardware
podés vos tenés querés
`.trim().split(/\s+/);

/** Existen sin tilde, pero como verbos que un informe casi nunca usa («yo grafico»): se avisa igual. */
export const LIKELY_ACCENT: Record<string, string> = {
  grafico: 'gráfico', numero: 'número', ultimo: 'último', publico: 'público', calculo: 'cálculo', deposito: 'depósito',
  transito: 'tránsito', limite: 'límite', limites: 'límites', catalogo: 'catálogo', diagnostico: 'diagnóstico',
  pronostico: 'pronóstico', liquido: 'líquido', critico: 'crítico', maquina: 'máquina', maquinas: 'máquinas', termino: 'término',
  lamina: 'lámina', laminas: 'láminas', medico: 'médico', valido: 'válido',
};
