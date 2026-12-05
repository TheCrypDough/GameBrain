local route = {2, 4, 1}
local channel, stage, restored = 1, 1, false
local message = "Find the first relay."

local function reset()
    channel, stage, restored = 1, 1, false
    message = "Find the first relay."
end

function love.keypressed(key)
    if key == "r" then
        reset()
    elseif restored then
        return
    elseif key == "right" then
        channel = channel % 4 + 1
    elseif key == "left" then
        channel = (channel + 2) % 4 + 1
    elseif key == "space" then
        if channel == route[stage] then
            stage = stage + 1
            restored = stage > #route
            message = restored and "Garden restored. Press R to return." or "Relay charged."
        else
            message = "Try the relay marked in gold."
        end
    end
end

function love.load(arguments)
    for _, value in ipairs(arguments) do
        if value == "--verify" then
            love.keypressed("space")
            assert(stage == 1 and not restored, "Wrong channel charged a relay.")
            love.keypressed("right")
            love.keypressed("space")
            assert(stage == 2 and channel == 2, "First relay stayed uncharged.")
            love.keypressed("right")
            love.keypressed("right")
            love.keypressed("space")
            love.keypressed("right")
            love.keypressed("space")
            assert(restored, "The route failed to restore the garden.")
            love.keypressed("r")
            assert(not restored and channel == 1 and stage == 1, "The garden did not reset.")
            print("Signal Garden: the relay route passed.")
            love.event.quit()
        end
    end
end

function love.draw()
    love.graphics.clear(0.06, 0.11, 0.11)
    love.graphics.setColor(0.92, 0.95, 0.84)
    love.graphics.print("SIGNAL GARDEN", 32, 32, 0, 2)
    love.graphics.print("Arrow keys to tune   Space to pulse   R to reset", 32, 80)
    for index = 1, 4 do
        local x = 32 + (index - 1) * 126
        love.graphics.setColor(0.12, 0.24, 0.25)
        love.graphics.rectangle("fill", x, 130, 114, 94, 6)
        if index == route[stage] then
            love.graphics.setColor(0.91, 0.75, 0.40)
            love.graphics.circle("fill", x + 88, 150, 6)
        end
        if index == channel then
            love.graphics.setColor(0.53, 0.88, 0.68)
            love.graphics.rectangle("line", x, 130, 114, 94, 6)
        end
        love.graphics.setColor(0.92, 0.95, 0.84)
        love.graphics.printf(tostring(index), x, 166, 114, "center")
    end
    love.graphics.print(message, 32, 258)
end
