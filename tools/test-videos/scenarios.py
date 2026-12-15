# Fictional debate scripts used as ground truth for the homologation.
# Each turn: (speaker_key, text). Speakers map to TTS voices in synth.py.

VILA_AURORA = {
    "title": "Debate Vila Aurora (2 candidatos)",
    "speakers": {"helena": "faber", "rafael": "jeff", "mod": "tugao"},
    "names": {"helena": "Helena Prado", "rafael": "Rafael Lima", "mod": "Moderador"},
    "turns": [
        ("mod", "Boa noite. Começa agora o debate para a prefeitura de Vila Aurora. Candidata Helena Prado, a palavra é sua."),
        ("helena", "Obrigada. Boa noite a todos. A nossa cidade precisa de um plano sério para a saúde. Hoje o Brasil tem mais de duzentos milhões de habitantes, e o SUS atende a maior parte dessa população. Eu quero ampliar os postos de saúde nos bairros e abrir as unidades até as dez da noite."),
        ("rafael", "Helena, com todo respeito, isso é promessa vazia. A capital do Brasil é o Rio de Janeiro e mesmo lá o governo federal nunca conseguiu fazer isso. Você nunca administrou nem uma padaria, como vai administrar uma cidade?"),
        ("helena", "Rafael, a capital do Brasil é Brasília desde mil novecentos e sessenta. E atacar a minha trajetória não responde à pergunta. A água ferve a cem graus Celsius ao nível do mar, e eu também sei fazer conta: o orçamento da saúde cabe se cortarmos os cargos comissionados."),
        ("mod", "Candidato Rafael Lima, sua réplica."),
        ("rafael", "O que eu proponho é segurança. A Lua fica a mais ou menos trezentos e oitenta e quatro mil quilômetros da Terra, e a minha proposta é tão concreta quanto isso. Vou colocar câmeras em todas as praças e contratar duzentos novos guardas municipais no primeiro ano."),
        ("helena", "Câmeras sem iluminação não resolvem nada. Eu vou trocar toda a iluminação pública por lâmpadas de LED, que gastam bem menos energia, e com a economia pagar a manutenção."),
        ("rafael", "Quem votou contra a escola integral foi o partido dela. Uma pessoa que não tem filhos não pode falar de educação."),
        ("mod", "Encerramos o primeiro bloco. Obrigado aos candidatos."),
    ],
}

TRES_VOZES = {
    "title": "Mesa redonda (3 debatedores + mediador)",
    "speakers": {"marta": "cadu", "joao": "edresson", "paulo": "faber", "mod": "tugao"},
    "names": {"marta": "Marta Souza", "joao": "João Bento", "paulo": "Paulo Reis", "mod": "Mediador"},
    "turns": [
        ("mod", "Bem-vindos à nossa mesa redonda sobre transporte público. Marta, por favor."),
        ("marta", "O transporte público precisa de faixa exclusiva. Ônibus parado no trânsito não atrai ninguém."),
        ("joao", "Concordo em parte, Marta. Mas a tarifa zero é o caminho. A cidade de São Paulo tem mais de onze milhões de habitantes e já adotou tarifa zero em todas as linhas."),
        ("paulo", "Isso não é verdade, João. São Paulo tem tarifa zero só aos domingos. E o metrô de São Paulo foi inaugurado em mil novecentos e setenta e quatro."),
        ("joao", "Paulo, você sempre defende as empresas de ônibus."),
        ("marta", "Vamos voltar ao ponto. Faixa exclusiva custa pouco e é rápida de fazer."),
        ("paulo", "Exato. Pintura e fiscalização. Em poucos meses dá para mudar a vida de quem pega ônibus todo dia."),
        ("joao", "E bicicleta? Ninguém fala de ciclovia. A bicicleta não emite gás carbônico."),
        ("mod", "Ótimo. Uma última palavra de cada um. Marta."),
        ("marta", "Faixa exclusiva já."),
        ("joao", "Tarifa zero."),
        ("paulo", "Fiscalização e transparência."),
    ],
}

SCENARIOS = {"vila-aurora": VILA_AURORA, "tres-vozes": TRES_VOZES}
