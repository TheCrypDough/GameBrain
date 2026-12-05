function love.conf(config)
    config.version = "11.5"
    config.window.title = "Signal Garden"
    config.window.width, config.window.height = 560, 320
    config.modules.audio = false
    for _, value in pairs(arg or {}) do
        if value == "--verify" then
            config.window = false
            config.modules.graphics = false
        end
    end
end
